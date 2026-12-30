package ru.dnevnik.formy;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Map;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class StepStoreTest {
    private static final ZoneId Z = ZoneId.of("Europe/Belgrade");
    private static final LocalDate D1 = LocalDate.of(2026, 5, 10), D2 = D1.plusDays(1);
    private static final long BOOT = at(D1.minusDays(3), 8, 0);
    private StepStore s;

    private static long at(LocalDate d, int h, int m) {
        return LocalDateTime.of(d, java.time.LocalTime.of(h, m)).atZone(Z).toInstant().toEpochMilli();
    }

    @Before public void init() { s = new StepStore(RuntimeEnvironment.getApplication()); }

    @Test public void firstReadingIsOnlyABaseline() {
        s.sample(40_000, at(D1, 9, 0), 7, BOOT, true, Z);
        assertEquals(0, s.on(D1));
        s.sample(40_120, at(D1, 9, 5), 7, BOOT, false, Z);
        assertEquals(120, s.on(D1));
    }

    @Test public void quietNightDoesNotLeakIntoYesterday() {
        s.sample(100, at(D1, 22, 0), 7, BOOT, false, Z);
        s.sample(110, at(D2, 7, 0), 7, BOOT, false, Z);
        assertEquals(0, s.on(D1));
        assertEquals(10, s.on(D2));
    }

    @Test public void gapIsSharedBetweenDays() {
        s.sample(1000, at(D1, 18, 0), 7, BOOT, true, Z);
        s.sample(5000, at(D2, 6, 0), 7, BOOT, true, Z);
        assertEquals(2000, s.on(D1));
        assertEquals(2000, s.on(D2));
    }

    @Test public void rebootStartsFromZeroAndKeepsTheDay() {
        s.sample(9000, at(D1, 9, 0), 7, BOOT, true, Z);
        s.sample(9500, at(D1, 10, 0), 7, BOOT, false, Z);
        s.sample(300, at(D1, 12, 0), 8, at(D1, 11, 0), true, Z);
        assertEquals(800, s.on(D1));
    }

    @Test public void rebootIsNoticedEvenWhenCounterIsAlreadyHigher() {
        s.sample(100, at(D1, 9, 0), 7, BOOT, true, Z);
        s.sample(600, at(D1, 12, 0), 8, at(D1, 11, 0), true, Z);
        assertEquals(600, s.on(D1));
    }

    @Test public void counterThatSurvivesRebootIsNotAddedWhole() {
        s.sample(500_000, at(D1, 9, 0), 7, BOOT, true, Z);
        s.sample(500_040, at(D1, 9, 30), 8, at(D1, 9, 20), true, Z);
        assertEquals(40, s.on(D1));
    }

    @Test public void splitAlwaysAddsUp() {
        Map<LocalDate, Long> p = StepStore.split(at(D1, 1, 7), at(D1.plusDays(3), 5, 3), 10_001, Z);
        assertEquals(4, p.size());
        assertEquals(10_001, p.values().stream().mapToLong(x -> x).sum());
        assertFalse(p.values().stream().anyMatch(x -> x < 0));
    }

    @Test public void oldDaysAreForgotten() {
        s.sample(0, at(D1, 9, 0), 7, BOOT, true, Z);
        s.sample(50, at(D1, 10, 0), 7, BOOT, false, Z);
        s.sample(60, at(D1.plusDays(61), 10, 0), 7, BOOT, false, Z);
        assertEquals(1, s.all().size());
    }
}
