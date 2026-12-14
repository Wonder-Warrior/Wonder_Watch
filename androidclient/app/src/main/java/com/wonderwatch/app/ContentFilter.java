package com.wonderwatch.app;

import android.content.Context;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

public final class ContentFilter {

    private static final String[] ESSENTIAL_HOSTS = {
        "wonder-warrior.github.io",
        "anilist.co",
        "api.jikan.moe",
        "myanimelist.net",
        "firebaseapp.com",
        "firebase.google.com",
        "firebaseio.com",
        "googleapis.com",
        "gstatic.com",
        "fonts.googleapis.com",
        "fonts.gstatic.com",
        "accounts.google.com",
        "accounts.youtube.com",
        "apis.google.com",
        "consent.google.com",
        "myaccount.google.com",
        "gds.google.com",
        "www.google.com",
        "googleusercontent.com",
        "youtube.com",
        "youtube-nocookie.com",
        "ytimg.com",
        "googlevideo.com",
        "cdn.tailwindcss.com",
        "cdnjs.cloudflare.com",
        "cdn.jsdelivr.net",
        "esm.sh",
        "localhost",
        "127.0.0.1"
    };

    private final Set<String> blockedDomains = new HashSet<String>(131072);
    private final List<String> blockedPatterns = new ArrayList<String>(128);
    private final CountDownLatch readyLatch = new CountDownLatch(1);
    private volatile boolean started = false;

    public void startPreload(final Context context) {
        if (started) return;
        started = true;
        final Context appContext = context.getApplicationContext();
        Thread loader = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    AssetManager assets = appContext.getAssets();
                    loadLines(assets, "shield/domains.txt", blockedDomains);
                    loadLines(assets, "shield/patterns.txt", blockedPatterns);
                } catch (Exception ignored) {
                } finally {
                    readyLatch.countDown();
                }
            }
        }, "WW-FilterLoader");
        loader.setPriority(Thread.MAX_PRIORITY);
        loader.start();
    }

    private void awaitReady(long timeoutMs) {
        try {
            readyLatch.await(timeoutMs, TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static void loadLines(AssetManager assets, String assetPath, java.util.Collection<String> target) {
        BufferedReader reader = null;
        try {
            reader = new BufferedReader(new InputStreamReader(assets.open(assetPath), StandardCharsets.UTF_8), 32768);
            String line;
            while ((line = reader.readLine()) != null) {
                String trimmed = line.trim();
                if (!trimmed.isEmpty()) target.add(trimmed);
            }
        } catch (Exception ignored) {
        } finally {
            if (reader != null) {
                try { reader.close(); } catch (Exception ignored) {}
            }
        }
    }

    public boolean shouldBlock(Uri uri, boolean isMainFrame) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))) {
            return false;
        }
        String host = uri.getHost();
        if (host == null || host.isEmpty()) return false;
        String lowerHost = host.toLowerCase(Locale.US);

        if (isEssentialHost(lowerHost)) return false;

        awaitReady(1200);

        if (isDomainBlocked(lowerHost)) return true;
        if (isMainFrame) return false;

        String path = uri.getEncodedPath();
        String query = uri.getEncodedQuery();
        String lowerPath = path != null ? path.toLowerCase(Locale.US) : "";
        if (lowerPath.endsWith(".ts") || lowerPath.endsWith(".m4s") ||
            lowerPath.endsWith(".mp4") || lowerPath.endsWith(".m3u8") ||
            lowerPath.endsWith(".vtt") || lowerPath.endsWith(".woff2")) {
            return false;
        }

        String target = query != null ? (lowerHost + lowerPath + "?" + query.toLowerCase(Locale.US)) : (lowerHost + lowerPath);
        for (int i = 0, len = blockedPatterns.size(); i < len; i++) {
            if (target.contains(blockedPatterns.get(i))) return true;
        }
        return false;
    }

    private boolean isDomainBlocked(String host) {
        String candidate = host;
        while (candidate != null && !candidate.isEmpty()) {
            if (blockedDomains.contains(candidate)) return true;
            int dot = candidate.indexOf('.');
            if (dot < 0 || dot == candidate.length() - 1) break;
            candidate = candidate.substring(dot + 1);
        }
        return false;
    }

    private static boolean isEssentialHost(String lowerHost) {
        if (lowerHost.startsWith("192.168.") || lowerHost.startsWith("10.") || lowerHost.endsWith(".local")) {
            return true;
        }
        if (lowerHost.startsWith("accounts.google.") || lowerHost.startsWith("consent.google.") || lowerHost.startsWith("myaccount.google.")) {
            return true;
        }
        for (String safe : ESSENTIAL_HOSTS) {
            if (lowerHost.equals(safe) || lowerHost.endsWith("." + safe)) return true;
        }
        return false;
    }

    public static WebResourceResponse emptyBlockedResponse() {
        return new WebResourceResponse(
            "text/plain",
            "utf-8",
            200,
            "OK",
            Collections.singletonMap("Access-Control-Allow-Origin", "*"),
            new ByteArrayInputStream(new byte[0])
        );
    }
}
