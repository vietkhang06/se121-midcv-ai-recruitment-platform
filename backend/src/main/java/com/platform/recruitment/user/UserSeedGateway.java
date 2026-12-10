package com.platform.recruitment.user;

import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Seed gateway keeping UserRepository encapsulated inside the user module. */
@Service
@RequiredArgsConstructor
public class UserSeedGateway {
    private final UserRepository userRepository;

    public Optional<User> findByEmail(String email) {
        return userRepository.findByEmail(email);
    }

    public User save(User user) {
        return userRepository.save(user);
    }
}
