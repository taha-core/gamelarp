package com.gamelarp.web;

import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import java.sql.SQLException;
import java.util.Comparator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;

/**
 * Turns every API error into {"message": "..."} with a matching status code, so the site can show
 * the message as it is. Internal details (SQL errors, stack traces) are logged, never sent.
 */
@RestControllerAdvice(basePackages = "com.gamelarp")
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<MessageResponse> invalid(MethodArgumentNotValidException e) {
        // Report one problem at a time, in the order the fields appear in the form.
        String message = e.getBindingResult().getFieldErrors().stream()
                .min(Comparator.comparingInt(error -> fieldOrder(error.getField())))
                .map(error -> error.getDefaultMessage())
                .orElse("Some of the fields are not valid.");
        return reply(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<MessageResponse> unreadable(HttpMessageNotReadableException e) {
        if (e.getMostSpecificCause() instanceof InvalidFormatException format && format.getTargetType().isEnum()) {
            return reply(HttpStatus.BAD_REQUEST, "Pick one of the listed options.");
        }
        return reply(HttpStatus.BAD_REQUEST, "The request body is not valid JSON for this form.");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<MessageResponse> tooLarge(MaxUploadSizeExceededException e) {
        return reply(HttpStatus.PAYLOAD_TOO_LARGE, "That file is too large. The limit is 8 MB.");
    }

    @ExceptionHandler({MissingServletRequestPartException.class, MissingServletRequestParameterException.class,
            MethodArgumentTypeMismatchException.class})
    ResponseEntity<MessageResponse> incomplete(Exception e) {
        return reply(HttpStatus.BAD_REQUEST, "Something is missing or not valid in that request.");
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    ResponseEntity<MessageResponse> mediaType(HttpMediaTypeNotSupportedException e) {
        return reply(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Send the form as application/json.");
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<MessageResponse> method(HttpRequestMethodNotSupportedException e) {
        return reply(HttpStatus.METHOD_NOT_ALLOWED, "This address does not accept " + e.getMethod() + " requests.");
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<MessageResponse> status(ResponseStatusException e) {
        HttpStatus status = HttpStatus.valueOf(e.getStatusCode().value());
        return reply(status, e.getReason() != null ? e.getReason() : status.getReasonPhrase());
    }

    /**
     * Errors the database itself raised for a row it refused.
     *
     * <ul>
     *   <li>A CHECK constraint: they count characters the way MySQL does (an emoji is one
     *       character; Java and the browser count two), so a text that passed validation can
     *       still be too short here. MySQL reports this as error 3819 with the generic SQLState
     *       HY000, which Spring does not classify, so the SQL error itself is checked.
     *   <li>A unique key: two requests raced past the "already exists" check.
     * </ul>
     */
    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<MessageResponse> database(DataAccessException e) {
        if (hasSqlError(e, MYSQL_CHECK_VIOLATED, SQLSTATE_CHECK_VIOLATED)) {
            log.info("Database refused a row: {}", e.getMostSpecificCause().getMessage());
            return reply(HttpStatus.BAD_REQUEST,
                    "This text is too short once emoji are counted as one character each. Please add a few more words.");
        }
        if (hasSqlError(e, MYSQL_DUPLICATE_KEY, SQLSTATE_UNIQUE_VIOLATED)) {
            log.info("Duplicate row refused: {}", e.getMostSpecificCause().getMessage());
            return reply(HttpStatus.CONFLICT, "That was already saved. Refresh the page and try again.");
        }
        if (e instanceof DataIntegrityViolationException) {
            log.info("Database refused a row: {}", e.getMostSpecificCause().getMessage());
            return reply(HttpStatus.BAD_REQUEST, "Some of these values were refused. Check the form and try again.");
        }
        return unexpected(e);
    }

    private static final int MYSQL_CHECK_VIOLATED = 3819;
    private static final int MYSQL_DUPLICATE_KEY = 1062;
    private static final String SQLSTATE_CHECK_VIOLATED = "23513";
    private static final String SQLSTATE_UNIQUE_VIOLATED = "23505";

    private static boolean hasSqlError(Throwable e, int mysqlCode, String sqlState) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SQLException sql && (sql.getErrorCode() == mysqlCode || sqlState.equals(sql.getSQLState()))) {
                return true;
            }
        }
        return false;
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<MessageResponse> unexpected(Exception e) {
        log.error("Unexpected API error", e);
        return reply(HttpStatus.INTERNAL_SERVER_ERROR, "Something went wrong on the server. Please try again.");
    }

    private static ResponseEntity<MessageResponse> reply(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(new MessageResponse(message));
    }

    private static int fieldOrder(String field) {
        return switch (field) {
            case "rating", "gameSlug" -> 0;
            case "vibe", "status" -> 1;
            case "authorName", "name", "username" -> 2;
            case "hoursPlayed", "email" -> 3;
            case "body", "message", "notes" -> 4;
            case "password" -> 5;
            case "confirmPassword" -> 6;
            default -> 7;
        };
    }
}
