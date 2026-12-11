package com.gamelarp.review;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReviewRepository extends JpaRepository<Review, Long> {

    /** Published reviews for one game, newest first. */
    List<Review> findByGameSlugAndPublishedTrueOrderByCreatedAtDescIdDesc(String gameSlug);
}
