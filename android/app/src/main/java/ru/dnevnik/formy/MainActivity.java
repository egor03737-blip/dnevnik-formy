package ru.dnevnik.formy;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import androidx.webkit.WebViewAssetLoader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/** Дневник в WebView и мост к тому, чего у страницы внутри приложения нет. */
public class MainActivity extends Activity {
    private static final String HOME = "https://" + WebViewAssetLoader.DEFAULT_DOMAIN + "/assets/index.html";
    private static final int PICK = 1, SAVE = 2, ASK = 3;

    private static long crashedAt;

    private WebView web;
    private StepStore store;
    private ValueCallback<Uri[]> picked;
    private String toSave;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        store = new StepStore(this);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.page));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "DnevnikApp");
        WebViewAssetLoader files = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return files.shouldInterceptRequest(r.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (WebViewAssetLoader.DEFAULT_DOMAIN.equals(r.getUrl().getHost())) return false;
                open(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // Без этого вместе со страницей упал бы и подсчёт шагов. Падает снова и снова — закрываемся.
                long now = SystemClock.elapsedRealtime();
                if (crashedAt != 0 && now - crashedAt < 60_000) finish(); else recreate();
                crashedAt = now;
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picked != null) picked.onReceiveValue(null);
                picked = cb;
                // Телефоны по-разному называют тип .json, поэтому показываем все файлы.
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                if (open(i, PICK)) return true;
                picked = null;
                return false;
            }
        });
        setContentView(frame());
        web.loadUrl(HOME);
    }

    /** С Android 15 страница рисуется под системными полосами: отступаем и красим их сами. */
    private View frame() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        View top = new View(this), bottom = new View(this);
        top.setBackgroundColor(getColor(R.color.clay));
        bottom.setBackgroundColor(getColor(R.color.page));
        box.addView(top, new LinearLayout.LayoutParams(-1, 0));
        box.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        box.addView(bottom, new LinearLayout.LayoutParams(-1, 0));
        if (Build.VERSION.SDK_INT >= 35) box.setOnApplyWindowInsetsListener((v, in) -> {
            android.graphics.Insets b = in.getInsets(
                WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            top.getLayoutParams().height = b.top;
            bottom.getLayoutParams().height = b.bottom;
            box.setPadding(b.left, 0, b.right, 0);
            box.requestLayout();
            return WindowInsets.CONSUMED;
        });
        return box;
    }

    @Override protected void onResume() {
        super.onResume();
        web.onResume();
        StepService.setScreen(this::tick);
        StepService.startIfWanted(this);
        tick();
    }

    @Override protected void onPause() {
        StepService.setScreen(null);
        web.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        ((android.view.ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    /** Сказать странице, что шаги или разрешения изменились. */
    private void tick() { web.evaluateJavascript("window.stepsTick&&stepsTick()", null); }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != ASK) return;
        StepService.startIfWanted(this);
        tick();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == PICK && picked != null) {
            picked.onReceiveValue(uri == null ? null : new Uri[] { uri });
            picked = null;
        } else if (code == SAVE && toSave != null) {
            if (uri != null) try (OutputStream o = getContentResolver().openOutputStream(uri, "wt")) {
                o.write(toSave.getBytes(StandardCharsets.UTF_8));
                web.evaluateJavascript("window.fileSaved&&fileSaved(true)", null);
            } catch (Exception e) {
                web.evaluateJavascript("window.fileSaved&&fileSaved(false)", null);
            }
            toSave = null;
        }
    }

    private boolean open(Intent i, int code) {
        try { startActivityForResult(i, code); return true; } catch (RuntimeException e) { return false; }
    }

    private boolean open(Intent i) { return open(i, 0); }

    private void askSteps() {
        store.setWanted(true);
        List<String> need = new ArrayList<>();
        if (!StepService.allowed(this)) need.add(Manifest.permission.ACTIVITY_RECOGNITION);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != 0)
            need.add(Manifest.permission.POST_NOTIFICATIONS);
        android.content.SharedPreferences p = getPreferences(MODE_PRIVATE);
        // После двух отказов Android окно больше не показывает: ведём в настройки приложения.
        if (!StepService.allowed(this) && p.getBoolean("asked", false)
            && !shouldShowRequestPermissionRationale(Manifest.permission.ACTIVITY_RECOGNITION)) {
            open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self()));
            return;
        }
        if (!need.isEmpty()) {
            p.edit().putBoolean("asked", true).apply();
            requestPermissions(need.toArray(new String[0]), ASK);
        }
        StepService.startIfWanted(this);
        tick();
    }

    private Uri self() { return Uri.fromParts("package", getPackageName(), null); }

    /** Методы зовёт страница, всегда не из главного потока. */
    private final class Bridge {
        @JavascriptInterface public String steps() throws JSONException {
            String state = !StepService.hasSensor(MainActivity.this) ? "nosensor"
                : !store.wanted() ? "off" : StepService.allowed(MainActivity.this) ? "on" : "denied";
            return new JSONObject().put("state", state)
                .put("battery", getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()))
                .put("days", new JSONObject(store.all())).toString();
        }

        @JavascriptInterface public void startSteps() { runOnUiThread(MainActivity.this::askSteps); }

        @JavascriptInterface public void stopSteps() {
            runOnUiThread(() -> {
                store.setWanted(false);
                StepService.flush();
                stopService(new Intent(MainActivity.this, StepService.class));
                store.forgetCounter(); // пауза в подсчёте не должна потом вернуться разом
                tick();
            });
        }

        @SuppressLint("BatteryLife")
        @JavascriptInterface public void allowBattery() {
            runOnUiThread(() -> open(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, self())));
        }

        @JavascriptInterface public void share(String text) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> open(Intent.createChooser(i, null)));
        }

        @JavascriptInterface public void copy(String text) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("", text)));
        }

        @JavascriptInterface public String paste() {
            ClipData c = getSystemService(ClipboardManager.class).getPrimaryClip();
            CharSequence s = c == null || c.getItemCount() == 0 ? null : c.getItemAt(0).coerceToText(MainActivity.this);
            return s == null ? "" : s.toString();
        }

        @JavascriptInterface public void save(String name, String text) {
            runOnUiThread(() -> {
                toSave = text;
                open(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE);
            });
        }
    }
}
