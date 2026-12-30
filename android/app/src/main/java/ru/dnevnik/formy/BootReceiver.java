package ru.dnevnik.formy;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Возобновляет подсчёт после включения телефона и обновления приложения. */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { StepService.startIfWanted(c); }
}
