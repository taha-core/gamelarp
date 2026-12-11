package com.gamelarp.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.orm.jpa.JpaSystemException;

class ApiExceptionHandlerTest {

    private final ApiExceptionHandler handler = new ApiExceptionHandler();

    @Test
    void mysqlCheckConstraintViolationIsA400() {
        // What Hibernate + Spring produce when a MySQL CHECK constraint refuses an insert.
        var sql = new SQLException("Check constraint 'chk_reviews_body' is violated.", "HY000", 3819);
        var e = new JpaSystemException(new RuntimeException("could not execute statement", sql));

        var response = handler.database(e);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody().message()).contains("emoji");
    }

    @Test
    void otherDatabaseErrorsAreA500WithoutDetails() {
        var e = new DataAccessResourceFailureException("Communications link failure to 127.0.0.1:3306");

        var response = handler.database(e);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getBody().message()).doesNotContain("3306");
    }
}
