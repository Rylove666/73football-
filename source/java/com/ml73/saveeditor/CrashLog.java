package com.ml73.saveeditor;

import android.content.Context;
import android.os.Build;

import java.io.File;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 崩溃记录：把未捕获异常的堆栈写到
 *   1) 应用外部目录 files/crash.txt（一定有权限）
 *   2) /sdcard/Download/DSH-Go/73ml-crash.txt（方便直接发给作者）
 * 只保留最近 3 次，避免无限增长。
 */
public final class CrashLog {

    private static volatile boolean installed = false;

    private CrashLog() { }

    public static void install(final Context ctx) {
        if (installed) return;
        installed = true;
        final Context app = ctx.getApplicationContext();
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            public void uncaughtException(Thread t, Throwable e) {
                try { write(app, t, e); } catch (Throwable ignored) { }
                if (prev != null) prev.uncaughtException(t, e);
            }
        });
    }

    private static void write(Context ctx, Thread t, Throwable e) {
        StringWriter sw = new StringWriter();
        PrintWriter pw = new PrintWriter(sw);
        pw.println("==== 73ML 崩溃 " + new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date()) + " ====");
        pw.println("版本: " + ApkUpdater.versionName(ctx) + " (" + ApkUpdater.versionCode(ctx) + ")");
        pw.println("设备: " + Build.MANUFACTURER + " " + Build.MODEL + " / Android " + Build.VERSION.RELEASE
                + " (SDK " + Build.VERSION.SDK_INT + ")");
        pw.println("线程: " + t.getName());
        e.printStackTrace(pw);
        pw.flush();
        String text = sw.toString();

        // 1) 应用私有外部目录
        try {
            File dir = ctx.getExternalFilesDir(null);
            if (dir != null) {
                if (!dir.exists()) dir.mkdirs();
                append(new File(dir, "crash.txt"), text);
            }
        } catch (Throwable ignored) { }

        // 2) 下载目录（方便直接分享）
        try {
            File out = new File("/sdcard/Download/DSH-Go");
            if (!out.exists()) out.mkdirs();
            append(new File(out, "73ml-crash.txt"), text);
        } catch (Throwable ignored) { }
    }

    private static void append(File f, String text) {
        FileOutputStream os = null;
        try {
            String old = "";
            if (f.exists() && f.length() < 256 * 1024) {
                byte[] b = new byte[(int) f.length()];
                java.io.FileInputStream in = new java.io.FileInputStream(f);
                int n = in.read(b);
                in.close();
                if (n > 0) old = new String(b, 0, n, "UTF-8");
            }
            os = new FileOutputStream(f, false);
            String merged = text + "\n" + old;
            // 只留最近 3 段
            int cut = 0, count = 0;
            while (count < 3) {
                int i = merged.indexOf("==== 73ML 崩溃", cut + 1);
                if (i < 0) break;
                cut = i;
                count++;
            }
            if (count >= 3 && cut > 0) merged = merged.substring(0, cut);
            os.write(merged.getBytes("UTF-8"));
        } catch (Throwable ignored) {
        } finally {
            if (os != null) try { os.close(); } catch (Throwable ignored) { }
        }
    }
}
