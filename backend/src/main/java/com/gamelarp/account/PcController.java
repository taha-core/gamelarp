package com.gamelarp.account;

import com.gamelarp.feature.Feature;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** What is in the player's PC, for "Can my PC run it". Only ever shown to that player. */
@RestController
@Feature("discovery")
@RequestMapping("/api/me/pc")
public class PcController {
    private static final String TEXT = "Keep each part under 100 characters.";
    private static final String SIZE = "Sizes are whole numbers of GB.";

    public record Pc(@Size(max = 60, message = TEXT) String os, @Size(max = 100, message = TEXT) String cpu,
                     @Size(max = 100, message = TEXT) String gpu,
                     @Min(value = 0, message = SIZE) @Max(value = 99999, message = SIZE) Integer ramGb,
                     @Min(value = 0, message = SIZE) @Max(value = 99999, message = SIZE) Integer vramGb,
                     @Min(value = 0, message = SIZE) @Max(value = 99999, message = SIZE) Integer storageGb) {
        static final Pc EMPTY = new Pc("", "", "", null, null, null);
    }

    private final JdbcClient db;

    public PcController(JdbcClient db) {
        this.db = db;
    }

    @GetMapping
    public Pc get(@AuthenticationPrincipal AppUserDetails me) {
        return db.sql("SELECT COALESCE(os, '') AS os, COALESCE(cpu, '') AS cpu, COALESCE(gpu, '') AS gpu, ram_gb, vram_gb, "
                        + "storage_gb FROM hardware_profiles WHERE user_id = ?")
                .param(me.getId()).query(Pc.class).optional().orElse(Pc.EMPTY);
    }

    @PutMapping
    @Transactional
    public Pc save(@Valid @RequestBody Pc pc, @AuthenticationPrincipal AppUserDetails me) {
        delete(me);
        db.sql("INSERT INTO hardware_profiles (user_id, os, cpu, gpu, ram_gb, vram_gb, storage_gb) VALUES (?, ?, ?, ?, ?, ?, ?)")
                .params(me.getId(), pc.os(), pc.cpu(), pc.gpu(), pc.ramGb(), pc.vramGb(), pc.storageGb()).update();
        return get(me);
    }

    @DeleteMapping
    public Pc delete(@AuthenticationPrincipal AppUserDetails me) {
        db.sql("DELETE FROM hardware_profiles WHERE user_id = ?").param(me.getId()).update();
        return Pc.EMPTY;
    }
}
