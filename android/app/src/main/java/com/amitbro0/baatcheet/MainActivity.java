package com.amitbro0.baatcheet;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Queue;

public class MainActivity extends BridgeActivity {

    private static final String LIVE_URL = "https://baat-cheet.proedithouse.workers.dev";

    private ActivityResultLauncher<String[]> webRtcPermissionLauncher;
    private ActivityResultLauncher<String> notificationPermissionLauncher;
    private final Queue<PendingWebRtcPermission> pendingWebRtcQueue = new ArrayDeque<>();
    private PendingWebRtcPermission activeWebRtcRequest = null;

    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private volatile boolean showingOfflinePage = false;
    private volatile boolean clearHistoryOnLiveLoad = false;

    private static final class PendingWebRtcPermission {
        final PermissionRequest request;
        final String[] missingPermissions;

        PendingWebRtcPermission(PermissionRequest request, String[] missingPermissions) {
            this.request = request;
            this.missingPermissions = missingPermissions;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerLaunchers();
        super.onCreate(savedInstanceState);

        Bridge activeBridge = getBridge();
        if (activeBridge == null || activeBridge.getWebView() == null) {
            return;
        }

        WebView webView = activeBridge.getWebView();
        configureWebView(webView);
        installClients(activeBridge, webView);
        registerBackNavigation(webView);
        registerNetworkRecovery(activeBridge, webView);
    }

    private void registerLaunchers() {
        webRtcPermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestMultiplePermissions(),
            (Map<String, Boolean> results) -> {
                PendingWebRtcPermission current = activeWebRtcRequest;
                activeWebRtcRequest = null;
                if (current != null) {
                    boolean allGranted = true;
                    for (String perm : current.missingPermissions) {
                        boolean granted = Boolean.TRUE.equals(results.get(perm)) ||
                            ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED;
                        if (!granted) {
                            allGranted = false;
                            break;
                        }
                    }
                    try {
                        if (allGranted) {
                            current.request.grant(current.request.getResources());
                        } else {
                            current.request.deny();
                        }
                    } catch (IllegalStateException ignored) {
                        // WebView permission request may have been cancelled while dialog was open
                    }
                }
                processNextWebRtcPermission();
            }
        );

        notificationPermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestPermission(),
            ignored -> {
                // Web layer syncs updated notification state via Permissions API / focus event
            }
        );
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView webView) {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        // Prevent Android system font-size settings from breaking mobile UI & calculator alignment
        settings.setTextZoom(100);

        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHapticFeedbackEnabled(true);
        webView.addJavascriptInterface(new BaatCheetNativeBridge(webView), "BaatCheetNative");
    }

    private void installClients(Bridge activeBridge, WebView webView) {
        final String offlineUrl = activeBridge.getLocalUrl() + "/offline.html";

        activeBridge.setWebViewClient(
            new BridgeWebViewClient(activeBridge) {
                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    showingOfflinePage = url != null && url.startsWith(offlineUrl);
                    if (!showingOfflinePage && clearHistoryOnLiveLoad && url != null && url.startsWith(LIVE_URL)) {
                        clearHistoryOnLiveLoad = false;
                        view.clearHistory();
                    }
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    super.onReceivedError(view, request, error);
                    if (request == null || !request.isForMainFrame()) {
                        return;
                    }
                    int code = error != null ? error.getErrorCode() : ERROR_UNKNOWN;
                    boolean isConnectivityError =
                        code == ERROR_HOST_LOOKUP ||
                        code == ERROR_CONNECT ||
                        code == ERROR_TIMEOUT ||
                        code == ERROR_IO ||
                        code == ERROR_UNKNOWN ||
                        !isNetworkAvailable();

                    if (isConnectivityError) {
                        showingOfflinePage = true;
                        clearHistoryOnLiveLoad = true;
                        view.post(() -> view.loadUrl(offlineUrl));
                    }
                }

                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    boolean handled = super.onRenderProcessGone(view, detail);
                    if (!handled) {
                        showingOfflinePage = false;
                        view.post(() -> view.loadUrl(LIVE_URL));
                        return true;
                    }
                    return true;
                }
            }
        );

        webView.setWebChromeClient(
            new BridgeWebChromeClient(activeBridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> handleWebRtcPermissionRequest(request));
                }
            }
        );
    }

    private void handleWebRtcPermissionRequest(PermissionRequest request) {
        if (request == null) return;

        List<String> resources = Arrays.asList(request.getResources());
        List<String> required = new ArrayList<>();

        if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
            required.add(Manifest.permission.CAMERA);
        }
        if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
            required.add(Manifest.permission.RECORD_AUDIO);
            required.add(Manifest.permission.MODIFY_AUDIO_SETTINGS);
        }

        if (required.isEmpty()) {
            try {
                request.grant(request.getResources());
            } catch (IllegalStateException ignored) {}
            return;
        }

        List<String> missing = new ArrayList<>();
        for (String perm : required) {
            if (ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED) {
                missing.add(perm);
            }
        }

        if (missing.isEmpty()) {
            try {
                request.grant(request.getResources());
            } catch (IllegalStateException ignored) {}
            return;
        }

        pendingWebRtcQueue.add(
            new PendingWebRtcPermission(request, missing.toArray(new String[0]))
        );
        processNextWebRtcPermission();
    }

    private void processNextWebRtcPermission() {
        if (activeWebRtcRequest != null || pendingWebRtcQueue.isEmpty()) {
            return;
        }
        activeWebRtcRequest = pendingWebRtcQueue.poll();
        if (activeWebRtcRequest != null) {
            webRtcPermissionLauncher.launch(activeWebRtcRequest.missingPermissions);
        }
    }

    private void registerBackNavigation(WebView webView) {
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (showingOfflinePage) {
                        moveTaskToBack(true);
                        return;
                    }
                    webView.evaluateJavascript(
                        "(function(){try{return window.__handleAndroidBack?window.__handleAndroidBack():'exit';}catch(e){return 'exit';}})()",
                        result -> {
                            if (result != null && result.contains("handled")) {
                                return;
                            }
                            if (webView.canGoBack()) {
                                String current = webView.getUrl();
                                if (current != null && !current.equals(LIVE_URL) && !current.equals(LIVE_URL + "/")) {
                                    webView.goBack();
                                    return;
                                }
                            }
                            moveTaskToBack(true);
                        }
                    );
                }
            }
        );
    }

    private void registerNetworkRecovery(Bridge activeBridge, WebView webView) {
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (connectivityManager == null) return;

        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                if (showingOfflinePage) {
                    runOnUiThread(() -> {
                        if (showingOfflinePage && !isFinishing()) {
                            showingOfflinePage = false;
                            clearHistoryOnLiveLoad = true;
                            webView.loadUrl(LIVE_URL);
                        }
                    });
                }
            }
        };

        try {
            connectivityManager.registerDefaultNetworkCallback(networkCallback);
        } catch (Exception ignored) {
            // Fallback safe on restricted OEM ROMs
        }
    }

    private boolean isNetworkAvailable() {
        if (connectivityManager == null) return true;
        try {
            Network active = connectivityManager.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = connectivityManager.getNetworkCapabilities(active);
            return caps != null && (
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
            );
        } catch (Exception e) {
            return true;
        }
    }

    private boolean isTrustedOrigin(String currentUrl) {
        if (currentUrl == null) return false;
        Bridge activeBridge = getBridge();
        String localPrefix = activeBridge != null ? activeBridge.getLocalUrl() : "https://localhost";
        return currentUrl.startsWith(LIVE_URL) || currentUrl.startsWith(localPrefix);
    }

    @Override
    public void onDestroy() {
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Exception ignored) {}
            networkCallback = null;
        }
        super.onDestroy();
    }

    public final class BaatCheetNativeBridge {
        private final WebView webView;

        BaatCheetNativeBridge(WebView webView) {
            this.webView = webView;
        }

        @JavascriptInterface
        public void minimizeApp() {
            runOnUiThread(() -> {
                if (isTrustedOrigin(webView.getUrl())) {
                    moveTaskToBack(true);
                }
            });
        }

        @JavascriptInterface
        public void reloadLive() {
            runOnUiThread(() -> {
                if (isTrustedOrigin(webView.getUrl())) {
                    showingOfflinePage = false;
                    clearHistoryOnLiveLoad = true;
                    webView.loadUrl(LIVE_URL);
                }
            });
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                return true;
            }
            return ContextCompat.checkSelfPermission(
                MainActivity.this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                if (!isTrustedOrigin(webView.getUrl())) return;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.POST_NOTIFICATIONS
                    ) != PackageManager.PERMISSION_GRANTED) {
                        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
                    }
                }
            });
        }
    }
}
