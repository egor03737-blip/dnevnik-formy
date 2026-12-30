package ru.dnevnik.formy;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Держит подписку на аппаратный шагомер, пока приложение закрыто.
 * Шаги считает сам датчик, служба просыпается вместе с телефоном и записывает итог.
 */
public class StepService extends Service implements SensorEventListener {
    private static final String TAG = "Steps", CHANNEL = "steps";
    private static final int NOTE = 1, BATCH_US = 60_000_000;

    private static StepService running;
    /** Открытый экран. Пока он есть, шаги приходят сразу, а не пачками раз в минуту. */
    private static Runnable screen;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Runnable commit = this::commit;
    private StepStore store;
    private SensorManager sensors;
    private Sensor counter;
    private boolean gap = true, queued;
    private long count = -1, at;

    static boolean hasSensor(Context c) {
        return c.getPackageManager().hasSystemFeature(PackageManager.FEATURE_SENSOR_STEP_COUNTER);
    }

    static boolean allowed(Context c) {
        return Build.VERSION.SDK_INT < 29
            || c.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
    }

    static void startIfWanted(Context c) {
        if (running != null || !new StepStore(c).wanted() || !hasSensor(c) || !allowed(c)) return;
        try {
            c.startForegroundService(new Intent(c, StepService.class));
        } catch (RuntimeException e) {
            // Android не дал запуститься из фона. Датчик считает дальше, догоним при открытии.
            Log.w(TAG, "start refused", e);
        }
    }

    static void setScreen(Runnable r) {
        screen = r;
        if (running != null) running.listen();
    }

    /** Записать то, что датчик уже отдал, чтобы экран показал свежее число. */
    static void flush() {
        if (running != null) running.commit();
    }

    @Override public void onCreate() {
        super.onCreate();
        store = new StepStore(this);
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL, getString(R.string.channel), NotificationManager.IMPORTANCE_LOW));
        registerReceiver(newDay, new IntentFilter(Intent.ACTION_DATE_CHANGED));
        running = this;
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        try {
            startForeground(NOTE, note());
        } catch (RuntimeException e) {
            Log.w(TAG, "foreground refused", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!store.wanted() || !allowed(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (counter == null) listen();
        return START_STICKY;
    }

    private void listen() {
        if (sensors == null) sensors = getSystemService(SensorManager.class);
        if (counter == null) counter = sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (counter == null) { stopSelf(); return; }
        sensors.unregisterListener(this);
        sensors.registerListener(this, counter, SensorManager.SENSOR_DELAY_NORMAL, screen != null ? 0 : BATCH_US);
    }

    @Override public void onSensorChanged(SensorEvent e) {
        ZoneId zone = ZoneId.systemDefault();
        long now = System.currentTimeMillis();
        long t = now - (SystemClock.elapsedRealtimeNanos() - e.timestamp) / 1_000_000;
        // У части датчиков своё время отсчёта; такое показание относим к текущей минуте.
        if (t > now || t < Math.max(at, store.lastAt())) t = now;
        // Пачка могла накопиться через полночь: вчерашнее записываем до сегодняшнего.
        if (count >= 0 && !StepStore.day(at, zone).equals(StepStore.day(t, zone))) commit();
        count = (long) e.values[0];
        at = t;
        if (!queued) { queued = true; ui.postDelayed(commit, 1000); }
    }

    private void commit() {
        ui.removeCallbacks(commit);
        queued = false;
        if (count < 0) return;
        long bootAt = System.currentTimeMillis() - SystemClock.elapsedRealtime();
        int boot = Settings.Global.getInt(getContentResolver(), Settings.Global.BOOT_COUNT, 0);
        store.sample(count, at, boot, bootAt, gap, ZoneId.systemDefault());
        count = -1;
        gap = false;
        showNote();
        if (screen != null) screen.run();
    }

    private void showNote() { getSystemService(NotificationManager.class).notify(NOTE, note()); }

    private Notification note() {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        String n = NumberFormat.getIntegerInstance().format(store.on(LocalDate.now()));
        return new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_steps)
            .setColor(getColor(R.color.clay))
            .setContentTitle(getString(R.string.steps_today, n))
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .build();
    }

    private final BroadcastReceiver newDay = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { showNote(); }
    };

    @Override public void onDestroy() {
        commit();
        if (!store.wanted()) store.forgetCounter();
        if (sensors != null) sensors.unregisterListener(this);
        unregisterReceiver(newDay);
        getSystemService(NotificationManager.class).cancel(NOTE);
        running = null;
        super.onDestroy();
    }

    @Override public void onAccuracyChanged(Sensor s, int a) {}
    @Override public IBinder onBind(Intent i) { return null; }
}
