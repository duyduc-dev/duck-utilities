package com.duckutils.core.facade.impl;

import com.duckutils.agent.services.MemoryEditService;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.core.service.JwtService;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class MemoryFacadeImplTest {

    @Test
    void anAdminSignedInAsTheUserCanNeitherReadNorChangeTheMemory() {
        MemoryService memories = mock(MemoryService.class);
        MemoryEditService edits = mock(MemoryEditService.class);
        JwtService jwt = mock(JwtService.class);
        when(jwt.extractImpersonator("t")).thenReturn(UUID.randomUUID());
        MemoryFacadeImpl facade = new MemoryFacadeImpl(memories, edits, jwt);
        UUID user = UUID.randomUUID();
        UUID id = UUID.randomUUID();

        List<Runnable> calls = List.of(
                () -> facade.settings(user, "t"),
                () -> facade.saveSettings(user, "t", null),
                () -> facade.documents(user, "t"),
                () -> facade.document(user, "t", id),
                () -> facade.create(user, "t", null),
                () -> facade.update(user, "t", id, null),
                () -> facade.delete(user, "t", id),
                () -> facade.deleteAll(user, "t"),
                () -> facade.edit(user, "t", null),
                () -> facade.export(user, "t"),
                () -> facade.versions(user, "t", id),
                () -> facade.deleted(user, "t"),
                () -> facade.restore(user, "t", id),
                () -> facade.purge(user, "t", id),
                () -> facade.suggestions(user, "t"),
                () -> facade.accept(user, "t", id),
                () -> facade.dismiss(user, "t", id));

        calls.forEach(call -> assertThatThrownBy(call::run).isInstanceOf(ForbiddenException.class));
        verifyNoInteractions(memories, edits);
    }
}
