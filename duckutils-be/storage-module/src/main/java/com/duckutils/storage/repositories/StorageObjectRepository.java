package com.duckutils.storage.repositories;

import com.duckutils.storage.entities.StorageBucket;
import com.duckutils.storage.entities.StorageObject;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface StorageObjectRepository extends JpaRepository<StorageObject, UUID> {

    Optional<StorageObject> findByBucketAndPath(StorageBucket bucket, String path);

    List<StorageObject> findByBucketIdAndIsDeletedFalse(UUID bucketId);

    Page<StorageObject> findByBucketIdAndIsDeletedFalse(UUID bucketId, Pageable pageable);

    @Query("SELECT o FROM StorageObject o WHERE o.bucket.id = :bucketId AND o.path LIKE :prefix AND o.isDeleted = false")
    List<StorageObject> findByBucketIdAndPathPrefix(@Param("bucketId") UUID bucketId, @Param("prefix") String prefix);

    @Query("SELECT COUNT(o) FROM StorageObject o WHERE o.bucket.id = :bucketId AND o.isDeleted = false")
    long countByBucketIdAndNotDeleted(@Param("bucketId") UUID bucketId);

    @Query("SELECT SUM(o.sizeBytes) FROM StorageObject o WHERE o.bucket.id = :bucketId AND o.isDeleted = false")
    Long sumSizeByBucketId(@Param("bucketId") UUID bucketId);
}