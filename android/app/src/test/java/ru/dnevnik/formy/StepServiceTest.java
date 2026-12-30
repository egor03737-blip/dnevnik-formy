package ru.dnevnik.formy;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.Application;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorManager;
import android.os.Looper;
import android.os.SystemClock;
import java.time.LocalDate;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.SensorEventBuilder;
import org.robolectric.shadows.ShadowSensor;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 34, 36})
public class StepServiceTest {
    private final Application app = RuntimeEnvironment.getApplication();
    private Sensor sensor;
    private StepStore store;
    private ServiceController<StepService> service;

    @Before public void phone() {
        shadowOf(app.getPackageManager()).setSystemFeature(PackageManager.FEATURE_SENSOR_STEP_COUNTER, true);
        sensor = ShadowSensor.newInstance(Sensor.TYPE_STEP_COUNTER);
        shadowOf(app.getSystemService(SensorManager.class)).addSensor(sensor);
        store = new StepStore(app);
    }

    @After public void stop() {
        StepService.setScreen(null);
        if (service != null) service.destroy();
    }

    private void allow() { shadowOf(app).grantPermissions(Manifest.permission.ACTIVITY_RECOGNITION); }

    private int run() {
        service = Robolectric.buildService(StepService.class).create();
        return service.get().onStartCommand(new Intent(), 0, 1);
    }

    private void steps(float total) {
        SensorEvent e = SensorEventBuilder.newBuilder().setSensor(sensor).setValues(new float[] { total })
            .setTimestamp(SystemClock.elapsedRealtimeNanos()).build();
        shadowOf(app.getSystemService(SensorManager.class)).sendSensorEventToListeners(e);
        shadowOf(Looper.getMainLooper()).idleFor(2, TimeUnit.SECONDS);
    }

    private String note() {
        var all = shadowOf(app.getSystemService(NotificationManager.class)).getAllNotifications();
        return all.isEmpty() ? null : all.get(0).extras.getString("android.title");
    }

    @Test public void countsWithNoScreenOpen() {
        allow();
        store.setWanted(true);
        assertEquals(Service.START_STICKY, run());
        steps(5000);
        steps(5007);
        steps(5030);
        assertEquals(30, store.on(LocalDate.now()));
        assertNotNull(note());
        assertTrue(note(), note().endsWith("30"));
    }

    @Test public void catchesUpAfterBeingKilled() {
        allow();
        store.setWanted(true);
        run();
        steps(100);
        service.destroy();
        run();
        steps(450);
        assertEquals(350, store.all().values().stream().mapToInt(x -> x).sum());
    }

    @Test public void openScreenHearsNewSteps() {
        allow();
        store.setWanted(true);
        run();
        int[] heard = {0};
        StepService.setScreen(() -> heard[0]++);
        steps(10);
        steps(11);
        assertEquals(2, heard[0]);
    }

    @Test public void stepsWhileTurnedOffAreNotCounted() {
        allow();
        store.setWanted(true);
        run();
        steps(100);
        store.setWanted(false);
        service.destroy();
        store.setWanted(true);
        run();
        steps(9000);
        steps(9005);
        assertEquals(5, store.on(LocalDate.now()));
    }

    @Test public void bootStartsOnlyWhenAskedAndAllowed() {
        Intent boot = new Intent(Intent.ACTION_BOOT_COMPLETED);
        new BootReceiver().onReceive(app, boot);
        assertNull(shadowOf(app).getNextStartedService());
        store.setWanted(true);
        new BootReceiver().onReceive(app, boot);
        assertNull(shadowOf(app).getNextStartedService());
        allow();
        new BootReceiver().onReceive(app, boot);
        assertEquals(StepService.class.getName(), shadowOf(app).getNextStartedService().getComponent().getClassName());
    }
}
