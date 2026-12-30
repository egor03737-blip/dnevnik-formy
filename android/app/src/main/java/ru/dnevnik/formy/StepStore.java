package ru.dnevnik.formy;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.TreeMap;

/**
 * Шаги по дням. Датчик отдаёт одно число: сколько шагов сделано с включения телефона.
 * Здесь оно превращается в прирост и раскладывается по датам.
 */
final class StepStore {
    private static final int KEEP_DAYS = 60;
    /** Быстрее 5 шагов в секунду не бегают: больше этого после перезагрузки быть не могло. */
    private static final int MAX_PER_SECOND = 5;

    private final SharedPreferences days, sensor;

    StepStore(Context c) {
        days = c.getSharedPreferences("steps", Context.MODE_PRIVATE);
        sensor = c.getSharedPreferences("sensor", Context.MODE_PRIVATE);
    }

    boolean wanted() { return sensor.getBoolean("wanted", false); }
    void setWanted(boolean on) { sensor.edit().putBoolean("wanted", on).apply(); }

    /** После паузы, на которой человек сам выключил подсчёт, прирост считать не от чего. */
    void forgetCounter() { sensor.edit().remove("counter").apply(); }

    long lastAt() { return sensor.getLong("at", 0); }

    int on(LocalDate d) { return days.getInt(d.toString(), 0); }

    Map<String, Integer> all() {
        Map<String, Integer> r = new TreeMap<>();
        for (Map.Entry<String, ?> e : days.getAll().entrySet()) r.put(e.getKey(), (Integer) e.getValue());
        return r;
    }

    /**
     * @param counter показание датчика
     * @param at      когда сделан последний шаг, мс
     * @param boot    номер включения телефона
     * @param bootAt  когда телефон включили, мс
     * @param gap     служба не работала с прошлого показания, и прирост надо разделить между днями
     */
    void sample(long counter, long at, int boot, long bootAt, boolean gap, ZoneId zone) {
        long last = sensor.getLong("counter", -1), lastAt = lastAt();
        SharedPreferences.Editor e = days.edit();
        if (last >= 0) {
            boolean rebooted = boot != sensor.getInt("boot", boot);
            long delta = counter - last;
            if (delta < 0) delta = counter;
            // На части телефонов счётчик переживает перезагрузку, тогда прирост уже верный.
            else if (rebooted && counter <= Math.max(0, at - bootAt) / 1000 * MAX_PER_SECOND) delta = counter;
            long from = rebooted ? Math.max(lastAt, bootAt) : lastAt;
            Map<LocalDate, Long> parts = split(gap ? from : at, at, delta, zone);
            for (Map.Entry<LocalDate, Long> p : parts.entrySet())
                if (p.getValue() > 0) e.putInt(p.getKey().toString(), on(p.getKey()) + p.getValue().intValue());
        }
        String oldest = day(at, zone).minusDays(KEEP_DAYS).toString();
        for (String k : days.getAll().keySet()) if (k.compareTo(oldest) < 0) e.remove(k);
        e.apply();
        sensor.edit().putLong("counter", counter).putLong("at", at).putInt("boot", boot).apply();
    }

    /** Делит шаги между днями пропорционально времени. Сумма всегда сходится. */
    static Map<LocalDate, Long> split(long from, long to, long steps, ZoneId zone) {
        Map<LocalDate, Long> r = new TreeMap<>();
        LocalDate end = day(to, zone);
        long given = 0;
        if (from < to) for (LocalDate d = day(from, zone); d.isBefore(end); d = d.plusDays(1)) {
            long till = d.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli();
            long upTo = Math.round((double) steps * (till - from) / (to - from));
            r.put(d, upTo - given);
            given = upTo;
        }
        r.put(end, steps - given);
        return r;
    }

    static LocalDate day(long ms, ZoneId zone) { return Instant.ofEpochMilli(ms).atZone(zone).toLocalDate(); }
}
