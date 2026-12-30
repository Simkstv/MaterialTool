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

public sealed record MaterialGroupBookingsDto(
  string OrganizationId,
  uint GroupId,
  string StartDate,
  string EndDate,
  bool ActionsAvailable,
  List<MaterialGroupDirectBookingDto> GroupBookings
);
