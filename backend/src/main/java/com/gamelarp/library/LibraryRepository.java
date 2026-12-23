package com.gamelarp.library;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

/** Games the player removed are left out of all of these (LibraryEntry's @SQLRestriction). */
public interface LibraryRepository extends JpaRepository<LibraryEntry, Long> {

    /** A player's library, most recently added first. */
    List<LibraryEntry> findByUserIdOrderByAddedAtDescIdDesc(Long userId);

    /** Locked until the change is saved, so two quick clicks are handled one after the other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<LibraryEntry> findByUserIdAndGameSlug(Long userId, String gameSlug);

    boolean existsByUserIdAndGameSlug(Long userId, String gameSlug);
}
