package com.duckutils.core.adapter;

import com.duckutils.agent.ports.UserDirectoryPort;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.usermanagement.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
@RequiredArgsConstructor
public class RepositoryUserDirectory implements UserDirectoryPort {

    private final UserRepository userRepository;

    @Override
    public UUID idByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException(ResponseStatus.USER_NOT_FOUND))
                .getId();
    }
}
