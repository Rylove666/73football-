package com.ml73.saveeditor;

import android.content.Context;
import android.os.Build;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 自动错误日志：任何一端（原生 / 页面）出问题都往同一个文件追加，
 * 位置 /sdcard/Download/DSH-Go/73ml-log.txt（外部目录不可写时退回应用私有目录）。
 */
public class DiagLog {

    private static final Object LOCK = new Object();
    private static final long MAX = 256 * 1024;   // 超过就轮转一份 .1

    public static File file(Context c) {
        try {
            File dir = new File("/sdcard/Download/DSH-Go");
            if (!dir.exists()) dir.mkdirs();
            if (dir.isDirectory() && dir.canWrite()) return new File(dir, "73ml-log.txt");
        } catch (Throwable ignored) { }
        try {
            File dir = c.getExternalFilesDir(null);
            if (dir == null) dir = c.getFilesDir();
            return new File(dir, "73ml-log.txt");
        } catch (Throwable t) {
            return new File(c.getFilesDir(), "73ml-log.txt");
        }
    }

    public static void w(Context c, String tag, String msg) {
        try {
            synchronized (LOCK) {
                File f = file(c);
                if (f.length() > MAX) {
                    File old = new File(f.getPath() + ".1");
                    if (old.exists()) old.delete();
                    f.renameTo(old);
                }
                String ts = new SimpleDateFormat("MM-dd HH:mm:ss.SSS", Locale.US).format(new Date());
                String th = Thread.currentThread().getName();
                String line = ts + " [" + th + "] " + tag + ": " + (msg == null ? "" : msg) + "\n";
                FileOutputStream os = new FileOutputStream(f, true);
                OutputStreamWriter ow = new OutputStreamWriter(os, "UTF-8");
                ow.write(line);
                ow.flush();
                ow.close();
            }
        } catch (Throwable ignored) { }
    }

    public static void w(Context c, String tag, Throwable t) {
        if (t == null) { w(c, tag, "(null)"); return; }
        StringBuilder sb = new StringBuilder();
        sb.append(t.getClass().getName()).append(": ").append(String.valueOf(t.getMessage()));
        StackTraceElement[] st = t.getStackTrace();
        int n = Math.min(st.length, 12);
        for (int i = 0; i < n; i++) sb.append("\n    at ").append(st[i].toString());
        w(c, tag, sb.toString());
    }

    public static void wCode(Context c, String tag, int code) {
        w(c, tag, "code=" + code);
    }

    public static String tail(Context c, int maxChars) {
        try {
            File f = file(c);
            if (!f.exists()) return "";
            long len = f.length();
            long from = Math.max(0, len - maxChars);
            java.io.RandomAccessFile raf = new java.io.RandomAccessFile(f, "r");
            raf.seek(from);
            byte[] buf = new byte[(int) (len - from)];
            raf.readFully(buf);
            raf.close();
            return new String(buf, "UTF-8");
        } catch (Throwable t) {
            return "";
        }
    }

    public static void clear(Context c) {
        try { file(c).delete(); } catch (Throwable ignored) { }
    }

    /** 启动时写一行环境信息，方便对照 */
    public static void header(Context c, String appVer) {
        w(c, "APP", "启动 " + appVer + " | " + Build.MANUFACTURER + " " + Build.MODEL
                + " | Android " + Build.VERSION.RELEASE + " (SDK " + Build.VERSION.SDK_INT + ")");
    }
}
