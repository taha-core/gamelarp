package com.gamelarp.library;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LibraryRepository extends JpaRepository<LibraryEntry, Long> {

    /** A player's library, most recently added first. */
    List<LibraryEntry> findByUserIdOrderByAddedAtDescIdDesc(Long userId);

    Optional<LibraryEntry> findByUserIdAndGameSlug(Long userId, String gameSlug);

    boolean existsByUserIdAndGameSlug(Long userId, String gameSlug);
}
