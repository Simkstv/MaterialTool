using System.Buffers.Binary;
using System.IO.Compression;

using Backend.Exceptions;

namespace Backend.Services;

// The browser converts images to a small PNG. Validate and canonicalize it
// server-side: fixed geometry, bounded inflation, no metadata or extra payload.
internal static class OrganizationLogo
{
  public const int MaxBase64Length = 400_000;
  private const int Size = 256;
  private static readonly byte[] Signature = [137, 80, 78, 71, 13, 10, 26, 10];

  public static byte[]? Decode(string? base64)
  {
    if (string.IsNullOrEmpty(base64)) return null;
    if (base64.Length > MaxBase64Length) throw Invalid();
    try
    {
      var source = Convert.FromBase64String(base64);
      if (!source.AsSpan().StartsWith(Signature)) throw Invalid();
      byte[]? header = null;
      using var compressed = new MemoryStream();
      var offset = Signature.Length;
      var ended = false;
      var dataClosed = false;
      while (offset <= source.Length - 12)
      {
        var length = BinaryPrimitives.ReadUInt32BigEndian(source.AsSpan(offset, 4));
        if (length > (uint)(source.Length - offset - 12)) throw Invalid();
        var type = source.AsSpan(offset + 4, 4);
        var data = source.AsSpan(offset + 8, (int)length);
        var crc = BinaryPrimitives.ReadUInt32BigEndian(source.AsSpan(offset + 8 + (int)length, 4));
        if (crc != Crc(type, data)) throw Invalid();
        offset += 12 + (int)length;

        if (header is null && !type.SequenceEqual("IHDR"u8)) throw Invalid();
        if (type.SequenceEqual("IHDR"u8))
        {
          if (header is not null || length != 13 ||
            BinaryPrimitives.ReadUInt32BigEndian(data[..4]) != Size ||
            BinaryPrimitives.ReadUInt32BigEndian(data.Slice(4, 4)) != Size ||
            data[8] != 8 || (data[9] != 2 && data[9] != 6) ||
            data[10] != 0 || data[11] != 0 || data[12] != 0) throw Invalid();
          header = data.ToArray();
        }
        else if (type.SequenceEqual("IDAT"u8))
        {
          if (dataClosed) throw Invalid();
          compressed.Write(data);
        }
        else if (type.SequenceEqual("IEND"u8))
        {
          if (length != 0 || offset != source.Length) throw Invalid();
          ended = true;
          break;
        }
        else
        {
          // Drop ancillary chunks including embedded profiles, text and EXIF.
          // Unknown critical chunks are not accepted.
          if ((type[0] & 32) == 0) throw Invalid();
          if (compressed.Length > 0) dataClosed = true;
        }
      }
      if (!ended || header is null || compressed.Length == 0) throw Invalid();
      var stride = 1 + Size * (header[9] == 6 ? 4 : 3);
      var pixels = new byte[Size * stride];
      compressed.Position = 0;
      using (var inflater = new ZLibStream(compressed, CompressionMode.Decompress, leaveOpen: true))
      {
        inflater.ReadExactly(pixels);
        if (inflater.ReadByte() != -1) throw Invalid();
      }
      for (var row = 0; row < Size; row++)
        if (pixels[row * stride] > 4) throw Invalid();

      // Recompress the validated scanlines and emit only IHDR, IDAT and IEND.
      using var canonicalData = new MemoryStream();
      using (var deflater = new ZLibStream(canonicalData, CompressionLevel.Fastest, leaveOpen: true))
        deflater.Write(pixels);
      using var output = new MemoryStream();
      output.Write(Signature);
      WriteChunk(output, "IHDR"u8, header);
      WriteChunk(output, "IDAT"u8, canonicalData.ToArray());
      WriteChunk(output, "IEND"u8, ReadOnlySpan<byte>.Empty);
      return output.ToArray();
    }
    catch (FormatException) { throw Invalid(); }
    catch (InvalidDataException) { throw Invalid(); }
    catch (EndOfStreamException) { throw Invalid(); }
  }

  private static void WriteChunk(Stream output, ReadOnlySpan<byte> type, ReadOnlySpan<byte> data)
  {
    Span<byte> value = stackalloc byte[4];
    BinaryPrimitives.WriteUInt32BigEndian(value, (uint)data.Length);
    output.Write(value);
    output.Write(type);
    output.Write(data);
    BinaryPrimitives.WriteUInt32BigEndian(value, Crc(type, data));
    output.Write(value);
  }

  private static uint Crc(ReadOnlySpan<byte> type, ReadOnlySpan<byte> data)
  {
    var crc = uint.MaxValue;
    foreach (var b in type) crc = UpdateCrc(crc, b);
    foreach (var b in data) crc = UpdateCrc(crc, b);
    return ~crc;
  }

  private static uint UpdateCrc(uint crc, byte value)
  {
    crc ^= value;
    for (var bit = 0; bit < 8; bit++)
      crc = (crc >> 1) ^ ((crc & 1) != 0 ? 0xedb88320u : 0u);
    return crc;
  }

  private static AppException Invalid() => new(400, "INVALID_ORGANIZATION_LOGO",
    "Das Organisationsbild ist ungültig. Bitte wähle das Bild erneut aus.");
}
