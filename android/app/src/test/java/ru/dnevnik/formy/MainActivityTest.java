package ru.dnevnik.formy;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.Application;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Looper;
import android.provider.Settings;
import android.view.ViewGroup;
import android.webkit.WebView;
import java.lang.reflect.Method;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 34, 36})
public class MainActivityTest {
    private final Application app = RuntimeEnvironment.getApplication();
    private ActivityController<MainActivity> c;
    private Object bridge;

    @Before public void open() {
        shadowOf(app.getPackageManager()).setSystemFeature(PackageManager.FEATURE_SENSOR_STEP_COUNTER, true);
        c = Robolectric.buildActivity(MainActivity.class).setup();
        ViewGroup box = (ViewGroup) ((ViewGroup) c.get().findViewById(android.R.id.content)).getChildAt(0);
        WebView web = (WebView) box.getChildAt(1);
        assertEquals("https://appassets.androidplatform.net/assets/index.html", shadowOf(web).getLastLoadedUrl());
        bridge = shadowOf(web).getJavascriptInterface("DnevnikApp");
    }

    private Object call(String name, Object... args) throws Exception {
        for (Method m : bridge.getClass().getDeclaredMethods()) if (m.getName().equals(name) && m.getParameterCount() == args.length) {
            m.setAccessible(true);
            Object r = m.invoke(bridge, args);
            shadowOf(Looper.getMainLooper()).idle();
            return r;
        }
        throw new NoSuchMethodException(name);
    }

    private String state() throws Exception { return new JSONObject((String) call("steps")).getString("state"); }

    @Test public void turningOnAsksThenStarts() throws Exception {
        assertEquals("off", state());
        assertNull(shadowOf(app).getNextStartedService());
        call("startSteps");
        assertEquals("denied", state());
        assertEquals(Manifest.permission.ACTIVITY_RECOGNITION, shadowOf(c.get()).getLastRequestedPermission().requestedPermissions[0]);
        shadowOf(app).grantPermissions(Manifest.permission.ACTIVITY_RECOGNITION);
        c.get().onRequestPermissionsResult(3, new String[0], new int[0]);
        assertEquals(StepService.class.getName(), shadowOf(app).getNextStartedService().getComponent().getClassName());
        assertEquals("on", state());
        call("stopSteps");
        assertEquals("off", state());
    }

    @Test public void refusedForGoodOpensSettings() throws Exception {
        call("startSteps");
        call("startSteps");
        assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, shadowOf(c.get()).getNextStartedActivity().getAction());
    }

    @Test public void clipboardShareAndFile() throws Exception {
        call("copy", "привет");
        assertEquals("привет", call("paste"));
        call("share", "отчёт");
        assertEquals(Intent.ACTION_CHOOSER, shadowOf(c.get()).getNextStartedActivity().getAction());
        call("save", "a.json", "{}");
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, shadowOf(c.get()).getNextStartedActivity().getAction());
    }

    @Test public void closesCleanly() {
        c.pause().stop().destroy();
        assertTrue(c.get().isDestroyed());
    }
}
