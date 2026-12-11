namespace Backend.Exceptions;

public sealed class AppException : Exception
{
  public int StatusCode { get; }
  public string ErrorCode { get; }

  public AppException(int statusCode, string errorCode, string message, Exception? innerException = null): base(message, innerException)
  {
    if (statusCode < 400 || statusCode > 599)
    {
      throw new ArgumentOutOfRangeException(nameof(statusCode));
    }
    StatusCode = statusCode;
    ErrorCode = errorCode;
  }
}