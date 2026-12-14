package com.duckutils.common;

/** Where uploaded avatars are: an avatar of id X is the object X of the bucket, served at the URL prefix + X. */
public final class Avatars {

    public static final String BUCKET = "avatars";
    public static final String URL_PREFIX = "/api/v1/avatars/";

    private Avatars() {
    }
}
