package com.wonderwatch.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

public final class MainActivity extends Activity {

    private static final String HOME_URL = "https://wonder-warrior.github.io/Wonder_Watch/";
    private static final int BG_DARK = Color.parseColor("#0C0D0C");
    private static final int SURFACE_1 = Color.parseColor("#131513");
    private static final int BRAND_LIME = Color.parseColor("#B4F030");
    private static final int TEXT_PRIMARY = Color.parseColor("#F2F4F0");
    private static final int TEXT_SECONDARY = Color.parseColor("#9BA097");
    private static final int REQ_RECORD_AUDIO = 4091;
    private static final int REQ_FILE_CHOOSER = 4092;

    private FrameLayout rootContainer;
    private FrameLayout contentContainer;
    private WebView webView;
    private SplashOverlayView splashOverlay;
    private LinearLayout errorOverlay;
    private FrameLayout fullscreenContainer;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private PermissionRequest pendingAudioPermissionRequest;
    private ValueCallback<Uri[]> pendingFilePathCallback;
    private Dialog authPopupDialog;
    private final ContentFilter contentFilter = new ContentFilter();
    private boolean initialPageRevealed = false;
    private boolean mainPageFinished = false;
    private int lastLoadProgress = 0;
    private int simFullscreenSeq = 0;
    private volatile boolean isEpisodeFsTransition = false;
    private int episodeFsTransitionSeq = 0;
    private volatile long lastExitedFullscreenAt = 0L;
    private int portraitResetSeq = 0;
    private volatile String anime4kMode = "off";
    private volatile int pendingResumeSec = 0;
    private volatile boolean partyActive = false;
    private volatile boolean voiceChatActive = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        contentFilter.startPreload(this);

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(BG_DARK);

        // Wrapper receives system bar / cutout insets so WebView never renders under status bar
        contentContainer = new FrameLayout(this);
        contentContainer.setBackgroundColor(BG_DARK);

        webView = new WebView(this);
        webView.setBackgroundColor(BG_DARK);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);
        configureWebSettings(webView.getSettings());

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WonderWebViewClient());
        webView.addJavascriptInterface(new AndroidBridge(), "WonderWatchAndroid");
        webView.setWebChromeClient(new WonderWebChromeClient());

        contentContainer.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        errorOverlay = createErrorOverlay();
        errorOverlay.setVisibility(View.GONE);
        contentContainer.addView(errorOverlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        rootContainer.addView(contentContainer, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        fullscreenContainer = new FrameLayout(this);
        fullscreenContainer.setBackgroundColor(BG_DARK);
        fullscreenContainer.setVisibility(View.GONE);
        rootContainer.addView(fullscreenContainer, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        splashOverlay = new SplashOverlayView(this);
        rootContainer.addView(splashOverlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        applySafeSystemInsets(contentContainer);
        setContentView(rootContainer);
        configureSystemBars();
        contentContainer.requestApplyInsets();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                new OnBackInvokedCallback() {
                    @Override
                    public void onBackInvoked() {
                        handleBackAction();
                    }
                }
            );
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            splashOverlay.setStatusText("Loading WonderWatch...");
            webView.loadUrl(HOME_URL);
            rootContainer.postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (!initialPageRevealed && !isFinishing()) {
                        initialPageRevealed = true;
                        splashOverlay.dismissAnimated();
                    }
                }
            }, 9000);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebSettings(WebSettings settings) {
        settings.setJavaScriptEnabled(true);
        settings.setDefaultTextEncodingName("UTF-8");
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        // Use modern clean Chrome User-Agent without Mobile Safari WebView indicators
        // Google OAuth blocks WebViews that match "Version/4.0" or "; wv"
        String ua = settings.getUserAgentString();
        if (ua != null) {
            String cleanUa = ua.replace("; wv)", ")")
                               .replace("; wv", "")
                               .replaceAll("Version/\\d+\\.\\d+\\s*", "");
            settings.setUserAgentString(cleanUa);
        }
    }

    private void configureSystemBars() {
        Window window = getWindow();
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        window.setStatusBarColor(BG_DARK);
        window.setNavigationBarColor(BG_DARK);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            window.getDecorView();
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
                controller.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }
        }
    }

    private void applySafeSystemInsets(final View targetView) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            targetView.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                    return insets;
                }
            });
        }
    }

    private LinearLayout createErrorOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setBackgroundColor(BG_DARK);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        int pad = dp(28);
        box.setPadding(pad, pad, pad, pad);

        TextView heading = new TextView(this);
        heading.setText("Connection Unavailable");
        heading.setTextColor(TEXT_PRIMARY);
        heading.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        heading.setGravity(Gravity.CENTER);
        box.addView(heading);

        TextView subtitle = new TextView(this);
        subtitle.setText("Please check your internet connection and try again.");
        subtitle.setTextColor(TEXT_SECONDARY);
        subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        subParams.topMargin = dp(8);
        subParams.bottomMargin = dp(20);
        box.addView(subtitle, subParams);

        Button retryBtn = new Button(this);
        retryBtn.setText("Retry");
        retryBtn.setTextColor(BG_DARK);
        retryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        retryBtn.setAllCaps(false);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(BRAND_LIME);
        btnBg.setCornerRadius(dp(4));
        retryBtn.setBackground(btnBg);
        retryBtn.setPadding(dp(28), dp(12), dp(28), dp(12));
        retryBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(final View v) {
                // Interactive tap bounce & pulse animation
                v.setEnabled(false);
                v.animate()
                    .scaleX(0.90f)
                    .scaleY(0.90f)
                    .setDuration(110)
                    .withEndAction(new Runnable() {
                        @Override
                        public void run() {
                            v.animate()
                                .scaleX(1.0f)
                                .scaleY(1.0f)
                                .setDuration(140)
                                .withEndAction(new Runnable() {
                                    @Override
                                    public void run() {
                                        // Fade out error overlay smoothly to dark background before reloading
                                        errorOverlay.animate()
                                            .alpha(0f)
                                            .setDuration(180)
                                            .withEndAction(new Runnable() {
                                                @Override
                                                public void run() {
                                                    errorOverlay.setVisibility(View.GONE);
                                                    errorOverlay.setAlpha(1f);
                                                    v.setEnabled(true);
                                                    // Stop any stalled loading and reload the clean URL directly
                                                    webView.stopLoading();
                                                    webView.loadUrl(HOME_URL);
                                                }
                                            })
                                            .start();
                                    }
                                })
                                .start();
                        }
                    })
                    .start();
            }
        });
        box.addView(retryBtn);

        return box;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        handleBackAction();
    }

    private void handleBackAction() {
        if (customFullscreenView != null) {
            if (customViewCallback != null) {
                customViewCallback.onCustomViewHidden();
            }
            exitVideoFullscreen();
            return;
        }
        if (authPopupDialog != null && authPopupDialog.isShowing()) {
            authPopupDialog.dismiss();
            return;
        }
        if (webView != null) {
            webView.evaluateJavascript(
                "(function(){try{if(typeof window.__wwHandleBack==='function'&&window.__wwHandleBack())return true;}catch(e){}return false;})()",
                new android.webkit.ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            finish();
                        }
                    }
                }
            );
            return;
        }
        finish();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        pauseMediaInWebView();
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        pauseMediaInWebView();
        super.onStop();
    }

    private void pauseMediaInWebView() {
        if (webView == null) return;
        try {
            webView.evaluateJavascript(
                "(function(){" +
                "try{document.querySelectorAll('video,audio').forEach(function(m){m.pause();});}catch(e){}" +
                "try{var f=document.getElementById('playerFrame');if(f&&f.contentWindow){" +
                "f.contentWindow.postMessage(JSON.stringify({event:'command',func:'pauseVideo'}),'*');" +
                "f.contentWindow.postMessage(JSON.stringify({command:'pause'}),'*');" +
                "f.contentWindow.postMessage('{\"type\":\"pause\"}','*');" +
                "}}catch(e){}" +
                "})();",
                null
            );
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onDestroy() {
        applyVoiceAudioRouting(false);
        if (authPopupDialog != null && authPopupDialog.isShowing()) {
            authPopupDialog.dismiss();
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    private void applyVoiceAudioRouting(final boolean active) {
        voiceChatActive = active;
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (active) {
                am.setMode(AudioManager.MODE_IN_COMMUNICATION);
                // Check if user has wired, USB, or Bluetooth headphones connected — keep headset if present,
                // otherwise route to loud speakerphone instead of the quiet phone earpiece!
                boolean hasExternalHeadset = false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    AudioDeviceInfo[] outputs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
                    if (outputs != null) {
                        for (AudioDeviceInfo dev : outputs) {
                            int t = dev.getType();
                            if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET
                                || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                                || t == AudioDeviceInfo.TYPE_USB_HEADSET
                                || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
                                || t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
                                || (Build.VERSION.SDK_INT >= 31 && t == AudioDeviceInfo.TYPE_BLE_HEADSET)) {
                                hasExternalHeadset = true;
                                break;
                            }
                        }
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    if (!hasExternalHeadset) {
                        for (AudioDeviceInfo dev : am.getAvailableCommunicationDevices()) {
                            if (dev.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) {
                                am.setCommunicationDevice(dev);
                                break;
                            }
                        }
                    } else {
                        am.clearCommunicationDevice();
                    }
                } else {
                    @SuppressWarnings("deprecation")
                    boolean wantSpeaker = !hasExternalHeadset;
                    am.setSpeakerphoneOn(wantSpeaker);
                }
            } else {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    try { am.clearCommunicationDevice(); } catch (Exception ignored) {}
                }
                try {
                    @SuppressWarnings("deprecation")
                    boolean off = false;
                    am.setSpeakerphoneOn(off);
                } catch (Exception ignored) {}
                am.setMode(AudioManager.MODE_NORMAL);
            }
        } catch (Exception ignored) {}
    }

    private void enterVideoFullscreen(View view, WebChromeClient.CustomViewCallback callback) {
        if (customFullscreenView != null) {
            callback.onCustomViewHidden();
            return;
        }
        simFullscreenSeq++;
        isEpisodeFsTransition = false;
        episodeFsTransitionSeq++;
        portraitResetSeq++;
        if (webView != null) {
            webView.evaluateJavascript("if(typeof window.__wwOnNativeFullscreenReady==='function')window.__wwOnNativeFullscreenReady();", null);
        }
        customFullscreenView = view;
        customViewCallback = callback;
        fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        fullscreenContainer.setVisibility(View.VISIBLE);
        webView.setVisibility(View.GONE);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        setImmersiveSystemBars(true);
    }

    private void exitVideoFullscreen() {
        if (customFullscreenView == null) return;
        lastExitedFullscreenAt = android.os.SystemClock.uptimeMillis();
        WebChromeClient.CustomViewCallback cb = customViewCallback;
        fullscreenContainer.removeAllViews();
        fullscreenContainer.setVisibility(View.GONE);
        customFullscreenView = null;
        customViewCallback = null;
        if (cb != null) {
            try {
                cb.onCustomViewHidden();
            } catch (Exception ignored) {}
        }
        webView.setVisibility(View.VISIBLE);
        if (!isEpisodeFsTransition) {
            // Delay portrait reset by 450ms: if the player exited fullscreen right before firing
            // an episode-ended/next event, beginEpisodeFullscreenTransition() cancels this cleanly.
            final int pSeq = ++portraitResetSeq;
            webView.postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (!isFinishing() && portraitResetSeq == pSeq && !isEpisodeFsTransition && customFullscreenView == null) {
                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                        setImmersiveSystemBars(false);
                    }
                }
            }, 450);
        }
    }

    private void dispatchSyntheticTap(final float x, final float y) {
        if (webView == null || customFullscreenView != null) return;
        final long downTime = android.os.SystemClock.uptimeMillis();
        android.view.MotionEvent down = android.view.MotionEvent.obtain(
            downTime, downTime, android.view.MotionEvent.ACTION_DOWN, x, y, 0
        );
        webView.dispatchTouchEvent(down);
        down.recycle();
        webView.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (webView == null || customFullscreenView != null) return;
                long upTime = android.os.SystemClock.uptimeMillis();
                android.view.MotionEvent up = android.view.MotionEvent.obtain(
                    downTime, upTime, android.view.MotionEvent.ACTION_UP, x, y, 0
                );
                webView.dispatchTouchEvent(up);
                up.recycle();
            }
        }, 45);
    }

    private void setImmersiveSystemBars(boolean immersive) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller == null) return;
            if (immersive) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            } else {
                controller.show(WindowInsets.Type.systemBars());
            }
        } else {
            @SuppressWarnings("deprecation")
            int flags = immersive
                ? (View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY)
                : View.SYSTEM_UI_FLAG_VISIBLE;
            getWindow().getDecorView().setSystemUiVisibility(flags);
        }
    }

    private void tryRevealWhenReady(final WebView view) {
        if (initialPageRevealed || !mainPageFinished || lastLoadProgress < 100) return;
        view.evaluateJavascript(
            "(function(){return document.readyState==='complete' && !!document.body && document.body.children.length>0;})()",
            new android.webkit.ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (initialPageRevealed) return;
                    if ("true".equals(value)) {
                        initialPageRevealed = true;
                        view.postDelayed(new Runnable() {
                            @Override
                            public void run() {
                                splashOverlay.dismissAnimated();
                            }
                        }, 150);
                    }
                }
            }
        );
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        ));
    }

    private final class AndroidBridge {
        @android.webkit.JavascriptInterface
        public void beginEpisodeFullscreenTransition() {
            // Set immediately on the binder thread so exitVideoFullscreen() never races ahead and flips to portrait
            isEpisodeFsTransition = true;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    final int tSeq = ++episodeFsTransitionSeq;
                    portraitResetSeq++;
                    isEpisodeFsTransition = true;
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    setImmersiveSystemBars(true);
                    if (webView != null) {
                        webView.postDelayed(new Runnable() {
                            @Override
                            public void run() {
                                if (!isFinishing() && episodeFsTransitionSeq == tSeq && isEpisodeFsTransition) {
                                    isEpisodeFsTransition = false;
                                    simFullscreenSeq++;
                                    if (webView != null) {
                                        webView.evaluateJavascript("if(typeof window.__wwOnNativeFullscreenReady==='function')window.__wwOnNativeFullscreenReady();", null);
                                    }
                                    if (customFullscreenView == null) {
                                        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                                        setImmersiveSystemBars(false);
                                    }
                                }
                            }
                        }, 8500);
                    }
                }
            });
        }

        @android.webkit.JavascriptInterface
        public void simulatePlayerFullscreen(final float leftFrac, final float topFrac, final float widthFrac, final float heightFrac) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    final int seq = ++simFullscreenSeq;
                    final int[] delays = new int[] { 550, 1450, 2500, 3700 };
                    for (final int delay : delays) {
                        webView.postDelayed(new Runnable() {
                            @Override
                            public void run() {
                                if (isFinishing() || webView == null || customFullscreenView != null || simFullscreenSeq != seq) return;
                                // Scroll bottom of playerFrame into the landscape viewport so the fullscreen button is on-screen
                                webView.evaluateJavascript(
                                    "(function(){var f=document.getElementById('playerFrame');if(!f||!window.innerWidth||!window.innerHeight)return '';try{f.scrollIntoView({block:'end',behavior:'instant'});}catch(e){}var r=f.getBoundingClientRect();return (r.left/window.innerWidth)+','+(r.top/window.innerHeight)+','+(r.width/window.innerWidth)+','+(r.height/window.innerHeight);})()",
                                    new android.webkit.ValueCallback<String>() {
                                        @Override
                                        public void onReceiveValue(String val) {
                                            if (isFinishing() || webView == null || customFullscreenView != null || simFullscreenSeq != seq) return;
                                            float lf = leftFrac, tf = topFrac, wf = widthFrac, hf = heightFrac;
                                            if (val != null) {
                                                String cleaned = val.replace("\"", "").trim();
                                                String[] p = cleaned.split(",");
                                                if (p.length == 4) {
                                                    try {
                                                        lf = Float.parseFloat(p[0]);
                                                        tf = Float.parseFloat(p[1]);
                                                        wf = Float.parseFloat(p[2]);
                                                        hf = Float.parseFloat(p[3]);
                                                    } catch (Exception ignored) {}
                                                }
                                            }
                                            final float w = webView.getWidth();
                                            final float h = webView.getHeight();
                                            if (w <= 0 || h <= 0 || wf <= 0 || hf <= 0) return;

                                            // Wake auto-hidden mobile player controls first, then tap bottom-right fullscreen button
                                            final float wakeX = Math.max(dp(12), Math.min(w - dp(12), (lf + wf * 0.5f) * w));
                                            final float wakeY = Math.max(dp(12), Math.min(h - dp(40), (tf + hf * 0.65f) * h));
                                            final float fsX = Math.max(dp(12), Math.min(w - dp(10), (lf + wf) * w - dp(22)));
                                            final float fsY = Math.max(dp(12), Math.min(h - dp(10), (tf + hf) * h - dp(22)));

                                            dispatchSyntheticTap(wakeX, wakeY);
                                            webView.postDelayed(new Runnable() {
                                                @Override
                                                public void run() {
                                                    if (isFinishing() || webView == null || customFullscreenView != null || simFullscreenSeq != seq) return;
                                                    dispatchSyntheticTap(fsX, fsY);
                                                }
                                            }, 240);
                                        }
                                    }
                                );
                            }
                        }, delay);
                    }
                }
            });
        }

        @android.webkit.JavascriptInterface
        public boolean isFullscreen() {
            return customFullscreenView != null || isEpisodeFsTransition;
        }

        @android.webkit.JavascriptInterface
        public void setAnime4kMode(String mode) {
            anime4kMode = Anime4kEngine.normalizeMode(mode);
            final String safeMode = anime4kMode;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView == null || isFinishing()) return;
                    webView.evaluateJavascript(Anime4kEngine.getEvalScript(MainActivity.this, safeMode), null);
                }
            });
        }

        @android.webkit.JavascriptInterface
        public String getAnime4kMode() {
            return anime4kMode;
        }

        @android.webkit.JavascriptInterface
        public void setResumeTime(int seconds) {
            pendingResumeSec = Math.max(0, seconds);
        }

        @android.webkit.JavascriptInterface
        public void setPartyActive(boolean active) {
            partyActive = active;
            if (!active && voiceChatActive) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        applyVoiceAudioRouting(false);
                    }
                });
            }
        }

        @android.webkit.JavascriptInterface
        public void setVoiceActive(final boolean active) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applyVoiceAudioRouting(active);
                }
            });
        }

        @android.webkit.JavascriptInterface
        public void controlPartyVideo(final String action, final int seconds) {
            if (action == null) return;
            final String act = action.trim().toLowerCase(java.util.Locale.US);
            if (!"play".equals(act) && !"pause".equals(act) && !"seek".equals(act) && !"sync".equals(act) && !"reset_rate".equals(act)) return;
            final int sec = Math.max(0, seconds);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (webView == null || isFinishing()) return;
                    webView.evaluateJavascript(
                        "(function(){try{var f=document.getElementById('playerFrame');if(f&&f.contentWindow){f.contentWindow.postMessage({source:'wonderwatch_control',action:'" + act + "',time:" + sec + "},'*');}}catch(e){}})()",
                        null
                    );
                }
            });
        }

        private String pendingUpdateApkUrl = null;
        private String pendingUpdateLocalVer = "";
        private String pendingUpdateRemoteVer = "";

        private String escapeJs(String s) {
            if (s == null) return "";
            return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\r", "").replace("\n", "\\n");
        }

        private void dispatchUpdateStatus(final String state, final String currentVer, final String latestVer, final String message, final int progress) {
            runOnUiThread(() -> {
                if (isFinishing() || webView == null) return;
                String json = "{\"state\":\"" + escapeJs(state) +
                    "\",\"platform\":\"android\",\"currentVersion\":\"" + escapeJs(currentVer) +
                    "\",\"latestVersion\":\"" + escapeJs(latestVer) +
                    "\",\"message\":\"" + escapeJs(message) +
                    "\",\"progress\":" + progress + "}";
                webView.evaluateJavascript("if(typeof window.__wwOnUpdateStatus==='function')window.__wwOnUpdateStatus(" + json + ");", null);
            });
        }

        @android.webkit.JavascriptInterface
        public void checkForUpdates() {
            new Thread(() -> {
                String currentVer = "2.4.0";
                try {
                    currentVer = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
                } catch (Exception ignored) {}
                final String localVer = currentVer;

                try {
                    java.net.URL url = new java.net.URL(HOME_URL + "version.json?t=" + System.currentTimeMillis());
                    java.net.HttpURLConnection conn = (java.net.HttpURLConnection) url.openConnection();
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(8000);
                    java.io.BufferedReader br = new java.io.BufferedReader(new java.io.InputStreamReader(conn.getInputStream()));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                    br.close();

                    org.json.JSONObject root = new org.json.JSONObject(sb.toString());
                    org.json.JSONObject androidObj = root.optJSONObject("android");
                    final String remoteVer = androidObj != null ? androidObj.optString("version", localVer) : localVer;
                    final String apkUrl = androidObj != null ? androidObj.optString("apkUrl", "") : "";
                    final boolean hasUpdate = isNewerVersion(remoteVer, localVer) && !apkUrl.isEmpty();

                    if (hasUpdate) {
                        pendingUpdateApkUrl = apkUrl;
                        pendingUpdateLocalVer = localVer;
                        pendingUpdateRemoteVer = remoteVer;
                        dispatchUpdateStatus("available", localVer, remoteVer, "A new version of WonderWatch Android is ready. Would you like to update now?", 0);
                    } else {
                        pendingUpdateApkUrl = null;
                        dispatchUpdateStatus("up_to_date", localVer, remoteVer, "You are running the latest version of WonderWatch Android.", 0);
                    }
                } catch (Exception e) {
                    dispatchUpdateStatus("error", localVer, "", "Unable to check for updates right now.", 0);
                }
            }).start();
        }

        @android.webkit.JavascriptInterface
        public void startUpdate() {
            final String apkUrl = pendingUpdateApkUrl;
            final String localVer = pendingUpdateLocalVer;
            final String remoteVer = pendingUpdateRemoteVer;
            if (apkUrl == null || apkUrl.isEmpty()) {
                dispatchUpdateStatus("error", localVer, remoteVer, "No pending update found. Please check for updates again.", 0);
                return;
            }
            dispatchUpdateStatus("downloading", localVer, remoteVer, "Downloading WonderWatch v" + remoteVer + "...", 5);
            downloadAndInstallApk(apkUrl, localVer, remoteVer);
        }

        private boolean isNewerVersion(String remote, String local) {
            try {
                String[] r = remote.split("\\.");
                String[] l = local.split("\\.");
                int len = Math.max(r.length, l.length);
                for (int i = 0; i < len; i++) {
                    int rv = i < r.length ? Integer.parseInt(r[i].replaceAll("[^0-9]", "")) : 0;
                    int lv = i < l.length ? Integer.parseInt(l[i].replaceAll("[^0-9]", "")) : 0;
                    if (rv > lv) return true;
                    if (rv < lv) return false;
                }
            } catch (Exception ignored) {}
            return false;
        }

        private void downloadAndInstallApk(final String apkUrl, final String localVer, final String remoteVer) {
            try {
                final android.app.DownloadManager dm = (android.app.DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                if (dm == null) {
                    dispatchUpdateStatus("error", localVer, remoteVer, "Download service unavailable.", 0);
                    return;
                }
                android.app.DownloadManager.Request req = new android.app.DownloadManager.Request(Uri.parse(apkUrl));
                req.setTitle("WonderWatch Update");
                req.setDescription("Downloading latest APK...");
                req.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalFilesDir(MainActivity.this, android.os.Environment.DIRECTORY_DOWNLOADS, "WonderWatch-Update.apk");
                final long downloadId = dm.enqueue(req);

                final boolean[] completed = new boolean[] { false };
                new Thread(() -> {
                    while (!completed[0] && !isFinishing()) {
                        try {
                            Thread.sleep(350);
                            android.database.Cursor c = dm.query(new android.app.DownloadManager.Query().setFilterById(downloadId));
                            if (c != null) {
                                try {
                                    if (c.moveToFirst()) {
                                        int status = c.getInt(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_STATUS));
                                        long dlBytes = c.getLong(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                                        long totalBytes = c.getLong(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                                        if (status == android.app.DownloadManager.STATUS_FAILED) {
                                            completed[0] = true;
                                            dispatchUpdateStatus("error", localVer, remoteVer, "Download failed. Please try again.", 0);
                                            break;
                                        }
                                        if (totalBytes > 0) {
                                            int pct = (int) Math.min(99, (dlBytes * 100L) / totalBytes);
                                            dispatchUpdateStatus("downloading", localVer, remoteVer, "Downloading WonderWatch v" + remoteVer + "...", pct);
                                        }
                                    }
                                } finally {
                                    c.close();
                                }
                            }
                        } catch (Exception ignored) {
                            break;
                        }
                    }
                }).start();

                android.content.BroadcastReceiver onComplete = new android.content.BroadcastReceiver() {
                    @Override
                    public void onReceive(android.content.Context ctx, Intent intent) {
                        long id = intent.getLongExtra(android.app.DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                        if (id != downloadId) return;
                        completed[0] = true;
                        try { unregisterReceiver(this); } catch (Exception ignored) {}
                        Uri apkUri = dm.getUriForDownloadedFile(downloadId);
                        if (apkUri != null) {
                            dispatchUpdateStatus("installing", localVer, remoteVer, "Opening Android package installer...", 100);
                            Intent install = new Intent(Intent.ACTION_VIEW);
                            install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                            try { startActivity(install); } catch (Exception ignored) {}
                        } else {
                            dispatchUpdateStatus("error", localVer, remoteVer, "Downloaded APK could not be opened.", 0);
                        }
                    }
                };
                if (Build.VERSION.SDK_INT >= 33) {
                    registerReceiver(onComplete, new android.content.IntentFilter(android.app.DownloadManager.ACTION_DOWNLOAD_COMPLETE), android.content.Context.RECEIVER_EXPORTED);
                } else {
                    registerReceiver(onComplete, new android.content.IntentFilter(android.app.DownloadManager.ACTION_DOWNLOAD_COMPLETE));
                }
            } catch (Exception e) {
                dispatchUpdateStatus("error", localVer, remoteVer, "Update failed: " + e.getMessage(), 0);
            }
        }
    }

    private static boolean isTrustedAuthOrAppUri(String url) {
        if (url == null || url.isEmpty()) return false;
        if ("about:blank".equalsIgnoreCase(url)) return true;
        try {
            Uri uri = Uri.parse(url);
            String host = uri.getHost();
            if (host == null) return false;
            String lower = host.toLowerCase(java.util.Locale.US);
            if (lower.equals("wonder-warrior.github.io") || lower.endsWith(".wonder-warrior.github.io")
                || lower.equals("accounts.google.com") || lower.endsWith(".accounts.google.com")
                || lower.equals("firebaseapp.com") || lower.endsWith(".firebaseapp.com")
                || lower.startsWith("accounts.google.")
                || lower.equals("accounts.youtube.com")
                || lower.startsWith("myaccount.google.")
                || lower.startsWith("consent.google.")
                || lower.equals("gds.google.com")
                || lower.equals("apis.google.com")
                || lower.endsWith(".googleapis.com")
                || lower.endsWith(".gstatic.com")) {
                return true;
            }
            if (lower.endsWith(".google.com") && uri.getPath() != null) {
                String path = uri.getPath().toLowerCase(java.util.Locale.US);
                if (path.contains("oauth") || path.contains("signin") || path.contains("servicelogin") || path.contains("account") || path.contains("consent")) {
                    return true;
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    private static String getAppIntegrationScript() {
        return "(function(){" +
            "window.__WONDERWATCH_APP__=true;" +
            "try{if(location.hostname.indexOf('github.io')!==-1||location.hostname==='localhost'||location.hostname==='127.0.0.1'){" +
            "if(!document.getElementById('__ww_app_css')){" +
            "var ac=document.createElement('style');ac.id='__ww_app_css';" +
            "ac.textContent='*,*::before,*::after{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important;}input,textarea,select,[contenteditable=\"true\"]{-webkit-user-select:text!important;user-select:text!important;-webkit-touch-callout:default!important;}#navAppsLink,#mobileNavAppsLink,a[href=\"downloads.html\"]{display:none!important;}';" +
            "(document.head||document.documentElement).appendChild(ac);" +
            "}" +
            "}}catch(e){}" +
            "})();";
    }

    private final class WonderWebViewClient extends WebViewClient {

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (request != null && request.getUrl() != null && contentFilter.shouldBlock(request.getUrl(), request.isForMainFrame())) {
                return ContentFilter.emptyBlockedResponse();
            }
            return super.shouldInterceptRequest(view, request);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request == null || request.getUrl() == null) return false;
            Uri uri = request.getUrl();
            String url = uri.toString();
            String scheme = uri.getScheme();

            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
                return true;
            }
            if (contentFilter.shouldBlock(uri, true)) {
                return true;
            }

            // Keep WonderWatch & Google/Firebase auth inside the app
            if (isTrustedAuthOrAppUri(url)) {
                return false;
            }

            // Open user-initiated external official platform/metadata links in the system browser
            if (request.hasGesture() && request.isForMainFrame()) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }

            return !request.isForMainFrame();
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            view.evaluateJavascript(getAppIntegrationScript(), null);
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            super.onPageCommitVisible(view, url);
            view.evaluateJavascript(getAppIntegrationScript(), null);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            view.evaluateJavascript(getAppIntegrationScript(), null);
            mainPageFinished = true;
            tryRevealWhenReady(view);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request != null && request.isForMainFrame()) {
                // Clear the default Chromium "Webpage not available" error view (which displays the Android logo) with UTF-8 blank HTML
                view.loadDataWithBaseURL("https://wonder-warrior.github.io/Wonder_Watch/", "<html><head><meta charset='UTF-8'></head><body style='background:#0C0D0C;'></body></html>", "text/html", "UTF-8", null);
                splashOverlay.dismissAnimated();
                errorOverlay.setVisibility(View.VISIBLE);
            }
        }
    }

    private final class WonderWebChromeClient extends WebChromeClient {

        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            super.onProgressChanged(view, newProgress);
            lastLoadProgress = newProgress;
            if (newProgress >= 100 && mainPageFinished) {
                tryRevealWhenReady(view);
            }
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            enterVideoFullscreen(view, callback);
        }

        @Override
        public void onHideCustomView() {
            exitVideoFullscreen();
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            if (request == null) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Uri origin = request.getOrigin();
                    String originStr = origin != null ? origin.toString().toLowerCase(java.util.Locale.US) : "";
                    boolean trusted = originStr.contains("wonder-warrior.github.io")
                        || originStr.contains("localhost")
                        || originStr.contains("127.0.0.1");
                    boolean wantsAudio = false;
                    String[] resources = request.getResources();
                    if (resources != null) {
                        for (String r : resources) {
                            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) {
                                wantsAudio = true;
                                break;
                            }
                        }
                    }
                    if (!trusted || !wantsAudio) {
                        try { request.deny(); } catch (Exception ignored) {}
                        return;
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                        && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        if (pendingAudioPermissionRequest != null) {
                            try { pendingAudioPermissionRequest.deny(); } catch (Exception ignored) {}
                        }
                        pendingAudioPermissionRequest = request;
                        requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_RECORD_AUDIO);
                    } else {
                        try {
                            request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                        } catch (Exception ignored) {}
                    }
                }
            });
        }

        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
            if (pendingFilePathCallback != null) {
                try { pendingFilePathCallback.onReceiveValue(null); } catch (Exception ignored) {}
                pendingFilePathCallback = null;
            }
            pendingFilePathCallback = filePathCallback;
            try {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("video/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "video/mp4", "video/webm", "video/x-matroska", "video/*" });
                startActivityForResult(intent, REQ_FILE_CHOOSER);
                return true;
            } catch (Exception e) {
                pendingFilePathCallback = null;
                return false;
            }
        }

        @Override
        @SuppressLint("SetJavaScriptEnabled")
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            WebView.HitTestResult hit = view.getHitTestResult();
            String extra = hit != null ? hit.getExtra() : null;

            // Open user-initiated external links (Official Platforms, AniList, MAL, YouTube) in system browser
            if (isUserGesture && extra != null && (extra.startsWith("http://") || extra.startsWith("https://")) && !isTrustedAuthOrAppUri(extra)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(extra)));
                } catch (Exception ignored) {}
                return false;
            }

            // Route window.open (used by Google/Firebase account sign-in) into a full-screen dialog window
            final WebView popupView = new WebView(MainActivity.this);
            popupView.setBackgroundColor(BG_DARK);
            popupView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            configureWebSettings(popupView.getSettings());
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(popupView, true);

            LinearLayout dialogRoot = new LinearLayout(MainActivity.this);
            dialogRoot.setOrientation(LinearLayout.VERTICAL);
            dialogRoot.setBackgroundColor(BG_DARK);
            applySafeSystemInsets(dialogRoot);

            LinearLayout header = new LinearLayout(MainActivity.this);
            header.setOrientation(LinearLayout.HORIZONTAL);
            header.setGravity(Gravity.CENTER_VERTICAL);
            header.setBackgroundColor(SURFACE_1);
            header.setPadding(dp(18), dp(14), dp(14), dp(14));

            TextView titleView = new TextView(MainActivity.this);
            titleView.setText("WonderWatch Sign In");
            titleView.setTextColor(TEXT_PRIMARY);
            titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
            titleView.setTypeface(Typeface.DEFAULT_BOLD);
            LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                0,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                1f
            );
            header.addView(titleView, titleParams);

            Button closeBtn = new Button(MainActivity.this);
            closeBtn.setText("Done");
            closeBtn.setTextColor(BG_DARK);
            closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
            closeBtn.setTypeface(Typeface.DEFAULT_BOLD);
            closeBtn.setAllCaps(false);
            GradientDrawable closeBg = new GradientDrawable();
            closeBg.setColor(BRAND_LIME);
            closeBg.setCornerRadius(dp(4));
            closeBtn.setBackground(closeBg);
            closeBtn.setMinHeight(0);
            closeBtn.setMinimumHeight(0);
            closeBtn.setMinWidth(0);
            closeBtn.setMinimumWidth(0);
            closeBtn.setPadding(dp(14), dp(6), dp(14), dp(6));
            header.addView(closeBtn);

            dialogRoot.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ));
            dialogRoot.addView(popupView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            ));

            final Dialog pendingDialog = new Dialog(MainActivity.this, android.R.style.Theme_DeviceDefault_NoActionBar);
            pendingDialog.setContentView(dialogRoot, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            ));
            authPopupDialog = pendingDialog;

            closeBtn.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (pendingDialog.isShowing()) {
                        pendingDialog.dismiss();
                    }
                }
            });

            pendingDialog.setOnDismissListener(new DialogInterface.OnDismissListener() {
                @Override
                public void onDismiss(DialogInterface dialog) {
                    if (authPopupDialog == pendingDialog) {
                        authPopupDialog = null;
                    }
                    try {
                        popupView.destroy();
                    } catch (Exception ignored) {
                    }
                }
            });

            if (pendingDialog.getWindow() != null) {
                pendingDialog.getWindow().setBackgroundDrawable(new ColorDrawable(BG_DARK));
                pendingDialog.getWindow().setLayout(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                );
            }
            if (!isFinishing()) {
                pendingDialog.show();
            }

            popupView.setWebChromeClient(new WebChromeClient() {
                @Override
                public void onCloseWindow(WebView window) {
                    if (pendingDialog.isShowing()) {
                        pendingDialog.dismiss();
                    }
                }
            });

            popupView.setWebViewClient(new WebViewClient() {
                private void checkOrReject(String u) {
                    if (u != null && !u.isEmpty() && !"about:blank".equalsIgnoreCase(u) && !isTrustedAuthOrAppUri(u)) {
                        if (pendingDialog.isShowing()) {
                            pendingDialog.dismiss();
                        }
                    }
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                    if (req == null || req.getUrl() == null) return false;
                    String u = req.getUrl().toString();
                    if (!isTrustedAuthOrAppUri(u)) {
                        if (pendingDialog.isShowing()) {
                            pendingDialog.dismiss();
                        }
                        return true;
                    }
                    return false;
                }

                @Override
                public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                    checkOrReject(url);
                }
            });

            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(popupView);
            resultMsg.sendToTarget();
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && pendingFilePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                Uri uri = data.getData();
                if (uri != null) {
                    results = new Uri[] { uri };
                }
            }
            try { pendingFilePathCallback.onReceiveValue(results); } catch (Exception ignored) {}
            pendingFilePathCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_RECORD_AUDIO && pendingAudioPermissionRequest != null) {
            PermissionRequest req = pendingAudioPermissionRequest;
            pendingAudioPermissionRequest = null;
            boolean granted = grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            try {
                if (granted) {
                    req.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                } else {
                    req.deny();
                }
            } catch (Exception ignored) {}
        }
    }
}
