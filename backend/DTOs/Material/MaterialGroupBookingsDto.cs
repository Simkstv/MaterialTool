namespace Backend.DTOs.Material;

public sealed record MaterialGroupDirectBookingDto(
  string ActionId,
  string ActionTitle,
  string Scope,
  string StartDate,
  string EndDate,
  uint Quantity,
  string Note
);

public sealed record MaterialGroupItemBookingDto(
  string Source,
  string ActionId,
  string ActionTitle,
  string? BlockId,
  string? BlockTitle,
  string? SourceGroupName,
  string StartDate,
  string EndDate,
  ushort? StartMinutes,
  ushort? EndMinutes,
  uint Quantity
);

public sealed record MaterialGroupItemAvailabilityDto(
  uint MaterialId,
  uint Stock,
  uint RequiredAmount,
  uint BookedQuantity,
  uint AvailableQuantity,
  bool IsShortage,
  List<MaterialGroupItemBookingDto> Bookings
);

public sealed record MaterialGroupBookingsDto(
  string OrganizationId,
  uint GroupId,
  string StartDate,
  string EndDate,
  bool ActionsAvailable,
  List<MaterialGroupDirectBookingDto> GroupBookings,
  List<MaterialGroupItemAvailabilityDto> ItemAvailability
);
