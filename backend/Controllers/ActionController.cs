using System.Security.Claims;
using Backend.DTOs.Action;
using Backend.DTOs.Organization;
using Backend.Exceptions;
using Backend.Repositories;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace Backend.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/organizations/{organizationId}/actions")]
public sealed class ActionController(
  ActionRepository actionRepository,
  RealtimeEventBroker realtimeBroker,
  LoginAttemptLimiter attemptLimiter
) : ControllerBase
{
  private static readonly HashSet<string> InlineAttachmentContentTypes = new(StringComparer.OrdinalIgnoreCase)
  {
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
  };

  private bool TryActor(out ulong id) =>
    ulong.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id) && id != 0;

  private string? ReadClientId() =>
    RealtimeEventBroker.SanitizeClientId(Request.Headers["X-Client-Id"].ToString());

  private static ActionSummaryDto ToSummary(ActionDetailDto detail) => new(
    detail.Id,
    detail.OrganizationId,
    detail.Title,
    detail.StartDate,
    detail.EndDate,
    detail.Scope,
    detail.Icon,
    detail.Color,
    detail.Stickers,
    detail.LocationName,
    detail.LocationAddress,
    detail.LocationLat,
    detail.LocationLon,
    detail.ParticipantsCount,
    detail.HelpersCount,
    detail.ParticipantsLabel,
    detail.HasContent,
    detail.Revision,
    detail.CreatedAt,
    detail.UpdatedAt,
    detail.Modules,
    detail.IsAssigned,
    IsReady: detail.IsReady
  );

  // --------------------------------------------------
  // Actions
  // --------------------------------------------------

  [HttpGet]
  public async Task<IActionResult> GetAll(ulong organizationId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId);
    return Ok(await actionRepository.GetAllAsync(userId, organizationId, ct));
  }

  [HttpGet("{actionId}")]
  public async Task<IActionResult> GetById(ulong organizationId, ulong actionId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    return Ok(await actionRepository.GetByIdAsync(userId, organizationId, actionId, ct));
  }

  [HttpPost]
  [RequestSizeLimit(128_000)]
  public async Task<IActionResult> Create(
    ulong organizationId,
    [FromBody] ActionWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId);
    var values = request.Validate(updating: false);
    var created = await actionRepository.CreateAsync(userId, organizationId, values, ct);
    if (ulong.TryParse(created.Id, out var createdActionId))
    {
      realtimeBroker.Publish(
        "action.created",
        organizationId,
        createdActionId,
        entityId: created.Id,
        revision: created.Revision,
        actorUserId: userId,
        clientId: ReadClientId(),
        payload: ToSummary(created),
        requiredModuleFlag: OrganizationModulePolicy.Actions);
    }
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("{actionId}")]
  [RequestSizeLimit(128_000)]
  public async Task<IActionResult> Update(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    var values = request.Validate(updating: true);
    var updated = await actionRepository.UpdateAsync(userId, organizationId, actionId, values, ct);
    realtimeBroker.Publish(
      "action.updated",
      organizationId,
      actionId,
      entityId: updated.Id,
      revision: updated.Revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      payload: ToSummary(updated),
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    return Ok(updated);
  }

  [HttpDelete("{actionId}")]
  public async Task<IActionResult> Archive(
    ulong organizationId,
    ulong actionId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(actionId, revision);
    await actionRepository.ArchiveAsync(userId, organizationId, actionId, revision, ct);
    realtimeBroker.Publish(
      "action.archived",
      organizationId,
      actionId,
      entityId: actionId.ToString(),
      revision: revision + 1,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.Actions);
    return NoContent();
  }

  // --------------------------------------------------
  // Workgroups & members
  // --------------------------------------------------

  [HttpPost("{actionId}/workgroups")]
  [RequestSizeLimit(32_000)]
  public async Task<IActionResult> CreateWorkgroup(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionWorkgroupWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    var values = request.Validate(updating: false);
    var created = await actionRepository.CreateWorkgroupAsync(userId, organizationId, actionId, values, ct);
    PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, created.Id, created.Revision, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpGet("{actionId}/join-code")]
  public async Task<IActionResult> GetJoinCode(ulong organizationId, ulong actionId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    return Ok(await actionRepository.GetJoinCodeAsync(userId, organizationId, actionId, ct));
  }

  // Erzeugt den Code oder ersetzt ihn. Der alte gilt danach nicht mehr.
  [HttpPost("{actionId}/join-code")]
  public async Task<IActionResult> RenewJoinCode(ulong organizationId, ulong actionId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    return Ok(await actionRepository.RenewJoinCodeAsync(userId, organizationId, actionId, ct));
  }

  [HttpDelete("{actionId}/join-code")]
  public async Task<IActionResult> DisableJoinCode(ulong organizationId, ulong actionId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    await actionRepository.DisableJoinCodeAsync(userId, organizationId, actionId, ct);
    return NoContent();
  }

  [HttpPost("{actionId}/join")]
  [RequestSizeLimit(1_000)]
  public async Task<IActionResult> Join(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionJoinRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    if (!attemptLimiter.TryAcquireActionJoin(userId))
      throw new AppException(429, "TOO_MANY_ATTEMPTS", "Zu viele Versuche. Bitte warte ein paar Minuten.");
    var joined = await actionRepository.JoinWithCodeAsync(userId, organizationId, actionId, request.Code, ct);
    if (joined is not null)
      PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, joined.Id, joined.Revision, userId);
    return NoContent();
  }

  // Eigene Anfrage stellen oder zurückziehen. Die Live-Meldung enthält nur, dass sich etwas geändert hat.
  [HttpPost("{actionId}/join-request")]
  public async Task<IActionResult> RequestJoin(ulong organizationId, ulong actionId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    if (!attemptLimiter.TryAcquireActionJoin(userId))
      throw new AppException(429, "TOO_MANY_ATTEMPTS", "Zu viele Versuche. Bitte warte ein paar Minuten.");
    if (await actionRepository.RequestJoinAsync(userId, organizationId, actionId, ct))
      PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, null, null, userId);
    return NoContent();
  }

  [HttpDelete("{actionId}/join-request")]
  public async Task<IActionResult> WithdrawJoinRequest(ulong organizationId, ulong actionId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    if (await actionRepository.WithdrawJoinRequestAsync(userId, organizationId, actionId, ct))
      PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, null, null, userId);
    return NoContent();
  }

  [HttpPost("{actionId}/join-requests/{personId}/accept")]
  [RequestSizeLimit(1_000)]
  public async Task<IActionResult> AcceptJoinRequest(
    ulong organizationId,
    ulong actionId,
    ulong personId,
    [FromBody] ActionJoinRequestAcceptRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    await actionRepository.AcceptJoinRequestAsync(userId, organizationId, actionId, personId, request.Validate(), ct);
    PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, null, null, userId);
    return NoContent();
  }

  [HttpDelete("{actionId}/join-requests/{personId}")]
  public async Task<IActionResult> DeclineJoinRequest(ulong organizationId, ulong actionId, ulong personId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    await actionRepository.DeclineJoinRequestAsync(userId, organizationId, actionId, personId, ct);
    PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, null, null, userId);
    return NoContent();
  }

  // Nimmt eine Person der Organisation auf oder ändert, ob sie zur AK-Leitung gehört.
  [HttpPut("{actionId}/people/{personId}")]
  [RequestSizeLimit(1_000)]
  public async Task<IActionResult> SetPerson(
    ulong organizationId,
    ulong actionId,
    ulong personId,
    [FromBody] ActionPersonRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    await actionRepository.SetPersonAsync(userId, organizationId, actionId, personId, request.Lead, ct);
    PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, null, null, userId);
    return NoContent();
  }

  [HttpDelete("{actionId}/people/{personId}")]
  public async Task<IActionResult> RemovePerson(ulong organizationId, ulong actionId, ulong personId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    await actionRepository.RemovePersonAsync(userId, organizationId, actionId, personId, ct);
    PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, null, null, userId);
    return NoContent();
  }

  [HttpPut("{actionId}/workgroups/{workgroupId}")]
  [RequestSizeLimit(32_000)]
  public async Task<IActionResult> UpdateWorkgroup(
    ulong organizationId,
    ulong actionId,
    ulong workgroupId,
    [FromBody] ActionWorkgroupWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(workgroupId, request.Revision ?? 0, "INVALID_WORKGROUP_REVISION");
    var values = request.Validate(updating: true);
    var updated = await actionRepository.UpdateWorkgroupAsync(userId, organizationId, actionId, workgroupId, values, ct);
    PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, updated.Id, updated.Revision, userId);
    return Ok(updated);
  }

  [HttpPut("{actionId}/workgroups/{workgroupId}/members")]
  [RequestSizeLimit(32_000)]
  public async Task<IActionResult> ReplaceWorkgroupMembers(
    ulong organizationId,
    ulong actionId,
    ulong workgroupId,
    [FromBody] ActionWorkgroupMembersRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(workgroupId, request.Revision ?? 0, "INVALID_WORKGROUP_REVISION");
    var values = request.Validate();
    var updated = await actionRepository.ReplaceWorkgroupMembersAsync(userId, organizationId, actionId, workgroupId, values, ct);
    PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, updated.Id, updated.Revision, userId);
    return Ok(updated);
  }

  [HttpDelete("{actionId}/workgroups/{workgroupId}")]
  public async Task<IActionResult> ArchiveWorkgroup(
    ulong organizationId,
    ulong actionId,
    ulong workgroupId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(workgroupId, revision, "INVALID_WORKGROUP_REVISION");
    await actionRepository.ArchiveWorkgroupAsync(userId, organizationId, actionId, workgroupId, revision, ct);
    PublishActionDetailChanged("action.workgroup.changed", organizationId, actionId, workgroupId.ToString(), revision + 1, userId);
    return NoContent();
  }

  // --------------------------------------------------
  // Tasks
  // --------------------------------------------------

  [HttpPost("{actionId}/tasks")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> CreateTask(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionTaskWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    var values = request.Validate(updating: false);
    var created = await actionRepository.CreateTaskAsync(userId, organizationId, actionId, values, ct);
    PublishActionDetailChanged("action.task.changed", organizationId, actionId, created.Id, created.Revision, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("{actionId}/tasks/{taskId}")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> UpdateTask(
    ulong organizationId,
    ulong actionId,
    ulong taskId,
    [FromBody] ActionTaskWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(taskId, request.Revision ?? 0, "INVALID_TASK_REVISION");
    var values = request.Validate(updating: true);
    var updated = await actionRepository.UpdateTaskAsync(userId, organizationId, actionId, taskId, values, ct);
    PublishActionDetailChanged("action.task.changed", organizationId, actionId, updated.Id, updated.Revision, userId);
    return Ok(updated);
  }

  [HttpDelete("{actionId}/tasks/{taskId}")]
  public async Task<IActionResult> ArchiveTask(
    ulong organizationId,
    ulong actionId,
    ulong taskId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(taskId, revision, "INVALID_TASK_REVISION");
    await actionRepository.ArchiveTaskAsync(userId, organizationId, actionId, taskId, revision, ct);
    PublishActionDetailChanged("action.task.changed", organizationId, actionId, taskId.ToString(), revision + 1, userId);
    return NoContent();
  }

  // Alle Aufgaben dieser Aktion, automatische und eigene.
  [HttpGet("{actionId}/tasks")]
  public async Task<IActionResult> GetTasks(ulong organizationId, ulong actionId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    return Ok(await actionRepository.GetTaskOverviewAsync(userId, organizationId, actionId, ct));
  }

  // Status einer automatischen Aufgabe: von Hand erledigt oder offen, für alle nicht nötig oder automatisch.
  [HttpPut("{actionId}/auto-tasks/{taskKey}")]
  [RequestSizeLimit(1_000)]
  public async Task<IActionResult> SetAutoTask(
    ulong organizationId,
    ulong actionId,
    string taskKey,
    [FromBody] AutoTaskStatusRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    var status = request.Validate(taskKey);
    await actionRepository.SetAutoTaskAsync(userId, organizationId, actionId, taskKey, status, ct);
    PublishActionDetailChanged("action.task.changed", organizationId, actionId, null, null, userId);
    return NoContent();
  }

  // --------------------------------------------------
  // Notes
  // --------------------------------------------------

  [HttpPost("{actionId}/notes")]
  [RequestSizeLimit(32_000)]
  public async Task<IActionResult> CreateNote(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionNoteWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    var values = request.Validate(updating: false);
    var created = await actionRepository.CreateNoteAsync(userId, organizationId, actionId, values, ct);
    PublishActionDetailChanged("action.note.changed", organizationId, actionId, created.Id, created.Revision, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("{actionId}/notes/{noteId}")]
  [RequestSizeLimit(32_000)]
  public async Task<IActionResult> UpdateNote(
    ulong organizationId,
    ulong actionId,
    ulong noteId,
    [FromBody] ActionNoteWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(noteId, request.Revision ?? 0, "INVALID_NOTE_REVISION");
    var values = request.Validate(updating: true);
    var updated = await actionRepository.UpdateNoteAsync(userId, organizationId, actionId, noteId, values, ct);
    PublishActionDetailChanged("action.note.changed", organizationId, actionId, updated.Id, updated.Revision, userId);
    return Ok(updated);
  }

  [HttpDelete("{actionId}/notes/{noteId}")]
  public async Task<IActionResult> ArchiveNote(
    ulong organizationId,
    ulong actionId,
    ulong noteId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(noteId, revision, "INVALID_NOTE_REVISION");
    await actionRepository.ArchiveNoteAsync(userId, organizationId, actionId, noteId, revision, ct);
    PublishActionDetailChanged("action.note.changed", organizationId, actionId, noteId.ToString(), revision + 1, userId);
    return NoContent();
  }

  // --------------------------------------------------
  // Attachments (strict 5 MB limit, allowlist, inline PDF/image preview + external links)
  // --------------------------------------------------

  [HttpGet("{actionId}/attachments")]
  public async Task<IActionResult> GetAttachments(ulong organizationId, ulong actionId, [FromQuery] ulong? blockId, CancellationToken ct)
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    if (blockId == 0) return BadRequest();
    return Ok(await actionRepository.GetAttachmentsAsync(userId, organizationId, actionId, blockId, ct));
  }

  [HttpPost("{actionId}/attachments")]
  [RequestSizeLimit(8_000_000)]
  public async Task<IActionResult> UploadAttachment(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionAttachmentUploadRequest request,
    [FromQuery] ulong? blockId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    if (blockId == 0) return BadRequest();
    var values = request.Validate();
    var created = await actionRepository.CreateAttachmentAsync(userId, organizationId, actionId, values, ct, blockId);
    PublishActionDetailChanged("action.attachment.changed", organizationId, actionId, created.Id, created.Revision, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPost("{actionId}/attachments/links")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> CreateAttachmentLink(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionAttachmentLinkCreateRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    var values = request.Validate();
    var created = await actionRepository.CreateLinkAttachmentAsync(userId, organizationId, actionId, values, ct);
    PublishActionDetailChanged("action.attachment.changed", organizationId, actionId, created.Id, created.Revision, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpGet("{actionId}/attachments/{attachmentId}")]
  public async Task<IActionResult> DownloadAttachment(
    ulong organizationId,
    ulong actionId,
    ulong attachmentId,
    [FromQuery] ulong? blockId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    if (attachmentId == 0 || blockId == 0) return BadRequest();
    var file = await actionRepository.DownloadAttachmentAsync(userId, organizationId, actionId, attachmentId, ct, blockId);
    var isInline = InlineAttachmentContentTypes.Contains(file.ContentType);
    Response.Headers["X-Content-Type-Options"] = "nosniff";
    if (!isInline)
    {
      Response.Headers["Content-Security-Policy"] = "sandbox";
    }
    var disposition = new ContentDispositionHeaderValue(isInline ? "inline" : "attachment");
    disposition.SetHttpFileName(file.FileName);
    Response.Headers.ContentDisposition = disposition.ToString();
    return File(file.Content, file.ContentType);
  }

  [HttpDelete("{actionId}/attachments/{attachmentId}")]
  public async Task<IActionResult> ArchiveAttachment(
    ulong organizationId,
    ulong actionId,
    ulong attachmentId,
    [FromQuery] uint revision,
    [FromQuery] ulong? blockId,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    if (blockId == 0) return BadRequest();
    ActionValidation.RequireEntityRevision(attachmentId, revision, "INVALID_ATTACHMENT_REVISION");
    await actionRepository.ArchiveAttachmentAsync(userId, organizationId, actionId, attachmentId, revision, ct, blockId);
    PublishActionDetailChanged("action.attachment.changed", organizationId, actionId, attachmentId.ToString(), revision + 1, userId);
    return NoContent();
  }

  // --------------------------------------------------
  // Material items (action <-> material_id / group_id)
  // --------------------------------------------------

  [HttpPost("{actionId}/materials")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> CreateMaterialItem(
    ulong organizationId,
    ulong actionId,
    [FromBody] ActionMaterialItemWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    var values = request.Validate(updating: false);
    var created = await actionRepository.CreateMaterialItemAsync(userId, organizationId, actionId, values, ct);
    PublishActionDetailChanged("action.material.changed", organizationId, actionId, created.Id, created.Revision, userId);
    PublishMaterialLogChanged(organizationId, created.MaterialId, created.GroupId, userId);
    return StatusCode(StatusCodes.Status201Created, created);
  }

  [HttpPut("{actionId}/materials/{itemId}")]
  [RequestSizeLimit(16_000)]
  public async Task<IActionResult> UpdateMaterialItem(
    ulong organizationId,
    ulong actionId,
    ulong itemId,
    [FromBody] ActionMaterialItemWriteRequest request,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(itemId, request.Revision ?? 0, "INVALID_ACTION_MATERIAL_REVISION");
    var values = request.Validate(updating: true);
    var updated = await actionRepository.UpdateMaterialItemAsync(userId, organizationId, actionId, itemId, values, ct);
    PublishActionDetailChanged("action.material.changed", organizationId, actionId, updated.Id, updated.Revision, userId);
    return Ok(updated);
  }

  [HttpDelete("{actionId}/materials/{itemId}")]
  public async Task<IActionResult> ArchiveMaterialItem(
    ulong organizationId,
    ulong actionId,
    ulong itemId,
    [FromQuery] uint revision,
    CancellationToken ct
  )
  {
    if (!TryActor(out var userId)) return Unauthorized();
    ActionValidation.RequireScopeIds(organizationId, actionId);
    ActionValidation.RequireEntityRevision(itemId, revision, "INVALID_ACTION_MATERIAL_REVISION");
    await actionRepository.ArchiveMaterialItemAsync(userId, organizationId, actionId, itemId, revision, ct);
    PublishActionDetailChanged("action.material.changed", organizationId, actionId, itemId.ToString(), revision + 1, userId);
    realtimeBroker.Publish("material.log.changed", organizationId, actorUserId: userId, clientId: ReadClientId(), requiredModuleFlag: OrganizationModulePolicy.Material);
    realtimeBroker.Publish("material.group.log.changed", organizationId, actorUserId: userId, clientId: ReadClientId(), requiredModuleFlag: OrganizationModulePolicy.MaterialGroups);
    return NoContent();
  }

  private void PublishMaterialLogChanged(ulong organizationId, uint? materialId, uint? groupId, ulong userId)
  {
    if (materialId.HasValue)
      realtimeBroker.Publish("material.log.changed", organizationId, entityId: materialId.Value.ToString(), actorUserId: userId, clientId: ReadClientId(), requiredModuleFlag: OrganizationModulePolicy.Material);
    if (groupId.HasValue)
      realtimeBroker.Publish("material.group.log.changed", organizationId, entityId: groupId.Value.ToString(), actorUserId: userId, clientId: ReadClientId(), requiredModuleFlag: OrganizationModulePolicy.MaterialGroups);
  }

  private void PublishActionDetailChanged(
    string type,
    ulong organizationId,
    ulong actionId,
    string? entityId,
    uint? revision,
    ulong userId
  ) =>
    realtimeBroker.Publish(
      type,
      organizationId,
      actionId,
      entityId: entityId,
      revision: revision,
      actorUserId: userId,
      clientId: ReadClientId(),
      requiredModuleFlag: OrganizationModulePolicy.Actions);
}
