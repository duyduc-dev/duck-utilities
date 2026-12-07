package com.duckutils.storage.repositories;

import com.duckutils.storage.entities.StorageBucket;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface StorageBucketRepository extends JpaRepository<StorageBucket, UUID> {

    Optional<StorageBucket> findByName(String name);

    boolean existsByName(String name);
}