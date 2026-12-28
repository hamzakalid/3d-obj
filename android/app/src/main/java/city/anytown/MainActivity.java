package city.anytown;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;

/** The whole screen for the page of the game, whose files are all inside the app. */
public class MainActivity extends Activity {
    private static final String TAG = "Anytown";
    private static final int LEAST = 119; // the version of the WebView below which the page may not start

    private FrameLayout frame;
    private WebView web;
    private long back;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        frame = new FrameLayout(this);
        setContentView(frame);
        whole();
        // A full screen does not make room for the keyboard by itself.
        if (Build.VERSION.SDK_INT >= 30) frame.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets keys = insets.getInsets(WindowInsets.Type.ime());
            view.setPadding(0, 0, 0, keys.bottom);
            return new WindowInsets.Builder(insets).setInsets(WindowInsets.Type.ime(), Insets.NONE).build();
        });
        PackageInfo drawer = WebView.getCurrentWebViewPackage();
        if (drawer == null || version(drawer.versionName) >= LEAST) { begin(false); return; }
        new AlertDialog.Builder(this).setTitle(R.string.old_title).setMessage(R.string.old).setCancelable(false)
            .setPositiveButton(R.string.update, (dialog, which) -> { visit(Uri.parse("market://details?id=" + drawer.packageName)); finish(); })
            .setNegativeButton(R.string.anyway, (dialog, which) -> begin(false)).show();
    }
    private static int version(String name) { try { return Integer.parseInt(name.split("\\.")[0]); } catch (RuntimeException unknown) { return LEAST; } }

    /** careful: the phone could not carry the full picture. */
    private void begin(boolean careful) {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.paper));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setHapticFeedbackEnabled(false);
        web.setOnLongClickListener(view -> !(web.getHitTestResult().getType() == WebView.HitTestResult.EDIT_TEXT_TYPE)); // a thumb that stays marks no text
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "AnytownApp"); // src/city/core/shell.js
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.println(m.messageLevel() == ConsoleMessage.MessageLevel.ERROR ? Log.ERROR : Log.INFO, TAG, m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")"); return true; }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl(); if (!Files.HOST.equals(url.getHost())) return null;
                Files.Answer a = Files.answer(request.getMethod(), url.getPath(), getAssets()::open);
                return new WebResourceResponse(a.type, a.charset, a.status, a.status == 200 ? "OK" : "Not Found", Collections.singletonMap("Cache-Control", "no-store"), a.body); // they are on the phone already
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (Files.HOST.equals(request.getUrl().getHost())) return false;
                visit(request.getUrl()); return true;
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Log.e(TAG, "the page is gone, crashed: " + detail.didCrash());
                boolean again = !careful && view == web; close();
                if (!again) { finish(); return true; }
                Toast.makeText(MainActivity.this, R.string.lighter, Toast.LENGTH_LONG).show(); begin(true); return true;
            }
        });
        frame.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl(Files.PAGE + (careful ? "?careful" : ""));
        web.requestFocus();
    }
    private void close() { if (web == null) return; frame.removeView(web); web.destroy(); web = null; }

    /** Addresses of others, such as those of the credits, belong into the browser. */
    private void visit(Uri url) { try { startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException none) { Log.w(TAG, "nothing opens " + url); } }

    /** Back closes what is open in the game; pressed twice in the open city it leaves. */
    @SuppressWarnings("deprecation") @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("globalThis.city?.ui?.back?.() === true", done -> {
            if ("true".equals(done)) return;
            long now = SystemClock.uptimeMillis(); if (now - back < 2500) { finish(); return; }
            back = now; Toast.makeText(this, R.string.again, Toast.LENGTH_SHORT).show();
        });
    }

    @SuppressWarnings("deprecation") private void whole() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController bars = getWindow().getInsetsController(); if (bars == null) return;
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); bars.hide(WindowInsets.Type.systemBars());
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) whole(); }
    @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() { close(); super.onDestroy(); }

    /** What the page may ask of the app. */
    private final class Bridge {
        @JavascriptInterface public boolean save(String name, String base64) {
            try {
                byte[] picture = Base64.decode(base64, Base64.DEFAULT);
                String plain = name.replaceAll("[^\\p{L}\\p{N} ._-]", "_"), type = plain.endsWith(".png") ? "image/png" : plain.endsWith(".webp") ? "image/webp" : "image/jpeg";
                if (Build.VERSION.SDK_INT < 29) { try (OutputStream out = new FileOutputStream(new File(getExternalFilesDir(Environment.DIRECTORY_PICTURES), plain))) { out.write(picture); } return true; } // the gallery would need a permission there
                ContentValues about = new ContentValues();
                about.put(MediaStore.Images.Media.DISPLAY_NAME, plain); about.put(MediaStore.Images.Media.MIME_TYPE, type); about.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Anytown"); about.put(MediaStore.Images.Media.IS_PENDING, 1);
                Uri place = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, about); if (place == null) return false;
                try (OutputStream out = getContentResolver().openOutputStream(place)) { out.write(picture); } catch (IOException | RuntimeException error) { getContentResolver().delete(place, null, null); throw error; }
                about.clear(); about.put(MediaStore.Images.Media.IS_PENDING, 0); getContentResolver().update(place, about, null, null);
                return true;
            } catch (IOException | RuntimeException error) { Log.e(TAG, "the picture was not saved", error); return false; }
        }
    }
}
