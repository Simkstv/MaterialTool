using System.Diagnostics;
using Backend.Exceptions;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace Backend.Middleware;

public sealed class GlobalExceptionHandler : IExceptionHandler
{
    private readonly ILogger<GlobalExceptionHandler> _logger;

    public GlobalExceptionHandler(
        ILogger<GlobalExceptionHandler> logger
    )
    {
        _logger = logger;
    }

    public async ValueTask<bool> TryHandleAsync(
        HttpContext context,
        Exception exception,
        CancellationToken cancellationToken
    )
    {
        int statusCode = StatusCodes.Status500InternalServerError;
        string errorCode = "INTERNAL_SERVER_ERROR";
        string message = "Ein interner Serverfehler ist aufgetreten.";

        string traceId =
            Activity.Current?.Id ?? context.TraceIdentifier;

        // Anwendungsspezifische Fehler
        if (exception is AppException appException)
        {
            statusCode = appException.StatusCode;
            errorCode = appException.ErrorCode;
            message = appException.Message;
        }
        else if (exception is BadHttpRequestException badRequest)
        {
            statusCode = badRequest.StatusCode;
            errorCode = "INVALID_REQUEST";
            message = "Die Anfrage konnte nicht verarbeitet werden.";
        }

        // Serverfehler protokollieren
        if (statusCode >= 500)
        {
            _logger.LogError(
                exception,
                "Serverfehler {ErrorCode} | Status: {StatusCode} | TraceId: {TraceId}",
                errorCode,
                statusCode,
                traceId
            );
        }

        // HTTP-Statuscode setzen
        context.Response.StatusCode = statusCode;

        // Standardisierte Fehlerantwort
        var problemDetails = new ProblemDetails
        {
            Status = statusCode,
            Title = ReasonPhrases.GetReasonPhrase(statusCode),
            Detail = message,
            Instance = context.Request.Path
        };

        // Zusätzliche Informationen
        problemDetails.Extensions["errorCode"] = errorCode;
        problemDetails.Extensions["traceId"] = traceId;

        // Fehlerantwort zurückgeben
        await context.Response.WriteAsJsonAsync(
            problemDetails,
            options: null,
            contentType: "application/problem+json",
            cancellationToken: cancellationToken
        );

        return true;
    }
}