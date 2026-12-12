package com.ml73.saveeditor;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * APK 在线更新器（应用内更新，不跳浏览器）：
 *   检查 → 弹框告知是否最新 → 有新版本可「立即更新 / 跳过此版本 / 稍后」
 *   → 下载（带进度）→ 调系统安装器覆盖安装。
 *
 * 更新源，按顺序尝试第一个能用的：
 *   1. 用户在 App 里「更新源设置」填的地址（支持三种写法，见 parseSource）
 *   2. GitHub Releases 接口（DEFAULT_REPO，建好仓库后改这里即可）
 *   3. 旧版 update.json 清单（DEFAULT_JSON）
 *
 * GitHub 接口约定：
 *   GET https://api.github.com/repos/{owner}/{repo}/releases/latest
 *   - tag_name  形如 v14.6，用来当版本号（也可在上传的 update.json 里写 versionCode）
 *   - assets    里找 .apk（下载）和可选的 update.json（取精确 versionCode / sha256）
 */
public final class ApkUpdater {

    /* ====== 发布位：有 GitHub 账号后改这里 ====== */
    /** 默认仓库（owner/repo）。建好 Release 并上传 apk 后就会生效。 */
    public static final String DEFAULT_REPO = "Rylove666/73football-";
    /** 备用：普通 update.json 清单（局域网 / 自建地址） */
    public static final String[] DEFAULT_JSON = {};

    private static final String PREF = "ml73_apk";
    private static final String PREF_SOURCE = "source";        // 自定义更新源
    private static final String PREF_SKIP = "skipped_version"; // 跳过此版本
    private static final String APK_NAME = "update.apk";
    private static final int TIMEOUT = 12000;

    /** GitHub 下载加速镜像（按顺序尝试），留空则直连 */
    public static final String[] MIRRORS = {
            "https://gh-proxy.com/",
            "https://ghfast.top/"
    };
    private static final String PREF_PROXY = "proxy";

    private static volatile boolean busy = false;

    private ApkUpdater() { }

    private static Handler ui() { return new Handler(Looper.getMainLooper()); }

    private static void toast(final Context c, final String msg) {
        ui().post(new Runnable() {
            public void run() { Toast.makeText(c, msg, Toast.LENGTH_SHORT).show(); }
        });
    }


    /* ---------------- 弹框：长按复制更新源 ---------------- */

    static int dp(Context c, int v) {
        try { return (int) (v * c.getResources().getDisplayMetrics().density + 0.5f); }
        catch (Throwable t) { return v * 2; }
    }

    /** 复制到剪贴板（供弹框长按 / 网页调 AndroidBridge.copyText 共用） */
    public static void copyToClipboard(final Context c, final String text) {
        if (c == null || text == null || text.isEmpty()) return;
        try {
            Object svc = c.getSystemService(Context.CLIPBOARD_SERVICE);
            if (svc instanceof android.content.ClipboardManager) {
                ((android.content.ClipboardManager) svc).setPrimaryClip(
                        android.content.ClipData.newPlainText("73ML", text));
                toast(c, "已复制：" + (text.length() > 48 ? text.substring(0, 48) + "…" : text));
            }
        } catch (Throwable t) {
            toast(c, "复制失败：" + t.getMessage());
        }
    }

    /**
     * 带「长按复制」的提示框：正文用可选中 TextView，
     * 长按正文直接把 copyText 复制走；另外给一个显式的「复制」按钮。
     */
    private static AlertDialog.Builder msgDialog(final Activity act, String title, String message,
                                                 final String copyText) {
        android.widget.TextView tv = new android.widget.TextView(act);
        tv.setText(message);
        tv.setTextSize(14f);
        tv.setTextColor(0xFF1F2933);
        tv.setTextIsSelectable(true);
        int pad = dp(act, 20);
        tv.setPadding(pad, dp(act, 8), pad, dp(act, 8));
        if (copyText != null && !copyText.isEmpty()) {
            tv.setOnLongClickListener(new android.view.View.OnLongClickListener() {
                public boolean onLongClick(android.view.View v) {
                    copyToClipboard(act, copyText);
                    return true;
                }
            });
        }
        AlertDialog.Builder b = new AlertDialog.Builder(act).setTitle(title).setView(tv);
        if (copyText != null && !copyText.isEmpty()) {
            b.setNeutralButton("复制更新源", new DialogInterface.OnClickListener() {
                public void onClick(DialogInterface d, int w) { copyToClipboard(act, copyText); }
            });
        }
        return b;
    }

    /* ---------------- 可选代理（http / socks5） ---------------- */

    public static void setProxy(Context c, String hostPort, String type) {
        try {
            String hp = hostPort == null ? "" : hostPort.trim();
            String tp = type == null ? "http" : type.trim();
            // 支持 http://host:port、socks5://host:port 写法
            int p = hp.indexOf("://");
            if (p > 0) {
                tp = hp.substring(0, p).toLowerCase();
                hp = hp.substring(p + 3);
            }
            if (tp.startsWith("socks")) tp = "socks";
            c.getSharedPreferences(PREF, 0).edit()
                    .putString(PREF_PROXY, hp)
                    .putString(PREF_PROXY + "_type", tp)
                    .apply();
        } catch (Throwable ignored) { }
    }

    public static String proxyString(Context c) {
        try {
            String v = c.getSharedPreferences(PREF, 0).getString(PREF_PROXY, null);
            return (v == null || v.trim().isEmpty()) ? null : v.trim();
        } catch (Throwable ignored) { return null; }
    }

    /** 读系统/WiFi 上配置的代理（很多 VPN、Clash 客户端会写这里） */
    static java.net.Proxy systemProxy(Context c) {
        try {
            android.net.ConnectivityManager cm =
                    (android.net.ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return null;
            android.net.ProxyInfo pi = cm.getDefaultProxy();
            if (pi != null && pi.getHost() != null && pi.getPort() > 0) {
                return new java.net.Proxy(java.net.Proxy.Type.HTTP,
                        new java.net.InetSocketAddress(pi.getHost(), pi.getPort()));
            }
        } catch (Throwable ignored) { }
        return null;
    }

    static java.net.Proxy proxyOf(Context c) {
        String hp = proxyString(c);
        if (hp == null || hp.indexOf(':') < 0) {
            java.net.Proxy sp = systemProxy(c);
            return sp != null ? sp : java.net.Proxy.NO_PROXY;
        }
        try {
            String host = hp.substring(0, hp.indexOf(':')).trim();
            int port = Integer.parseInt(hp.substring(hp.indexOf(':') + 1).trim());
            String type = "http";
            try { type = c.getSharedPreferences(PREF, 0).getString(PREF_PROXY + "_type", "http"); } catch (Throwable ignored) { }
            return new java.net.Proxy(
                    "socks".equalsIgnoreCase(type) || "socks5".equalsIgnoreCase(type)
                            ? java.net.Proxy.Type.SOCKS : java.net.Proxy.Type.HTTP,
                    new java.net.InetSocketAddress(host, port));
        } catch (Throwable t) {
            return java.net.Proxy.NO_PROXY;
        }
    }

    /** GitHub 直链的候选地址：直连 → 镜像 */
    private static volatile boolean preferMirror = false;

    /** 加时间戳绕过 CDN / 镜像的缓存（update.json 这类元数据必须新鲜） */
    private static String bust(String url) {
        if (url == null || url.isEmpty()) return url;
        return url + (url.indexOf('?') < 0 ? "?" : "&") + "ml73=" + System.currentTimeMillis();
    }

    /**
     * 元数据请求的候选地址：**直连优先**。
     * 镜像（gh-proxy / ghfast）会缓存响应，曾导致「发了新版却读不到」。
     */
    private static java.util.List<String> candidates(String url) {
        java.util.ArrayList<String> out = new java.util.ArrayList<>();
        out.add(url);
        boolean gh = url.startsWith("https://github.com/") || url.startsWith("https://api.github.com/");
        if (gh) for (String m : MIRRORS) out.add(m + url);
        return out;
    }

    /**
     * APK 下载的候选地址：CDN / 镜像优先。
     * 同一个 tag 的 APK 内容不会变，缓存反而是好事；直连放最后兜底。
     */
    private static java.util.List<String> downloadCandidates(String url) {
        java.util.ArrayList<String> out = new java.util.ArrayList<>();
        boolean gh = url.startsWith("https://github.com/") || url.startsWith("https://api.github.com/");
        if (!gh) {
            out.add(url);
            return out;
        }
        for (String m : MIRRORS) out.add(m + url);
        out.add(url);
        return out;
    }

    /* ---------------- 升级后丢弃旧网页缓存 ---------------- */

    /**
     * App 换了版本后，缓存的线上页面（cache/web/index.html）里带着旧版 hook，
     * 新加的界面就永远显示不出来。这里在版本号变化时把它删掉，回落到 APK 内置页面。
     */
    public static void invalidateCachedPage(Context c, File f) {
        try {
            int cur = versionCode(c);
            android.content.SharedPreferences p = c.getSharedPreferences(PREF, 0);
            int last = p.getInt("last_app_version", 0);
            if (last == cur) return;
            p.edit().putInt("last_app_version", cur).apply();
            if (f == null) return;
            if (f.exists()) f.delete();
            File dir = f.getParentFile();
            if (dir != null) {
                File prev = new File(dir, "index.prev.html");
                if (prev.exists()) prev.delete();
                File tmp = new File(dir, "index.tmp");
                if (tmp.exists()) tmp.delete();
            }
        } catch (Throwable ignored) { }
    }

    /* ---------------- 版本号 ---------------- */

    public static int versionCode(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return p.versionCode;
        } catch (Throwable t) { return 0; }
    }

    public static String versionName(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return p.versionName == null ? "-" : p.versionName;
        } catch (Throwable t) { return "-"; }
    }

    /** 给页面显示用：当前安装版本 */
    public static String appInfo(Context c) {
        return "v" + versionName(c) + "（" + versionCode(c) + "）";
    }

    /** 点分版本号比较：a>b 返回正数 */
    static int compareVersion(String a, String b) {
        String[] x = String.valueOf(a).replaceAll("[^0-9.]", "").split("\\.");
        String[] y = String.valueOf(b).replaceAll("[^0-9.]", "").split("\\.");
        int n = Math.max(x.length, y.length);
        for (int i = 0; i < n; i++) {
            int xi = (i < x.length && x[i].length() > 0) ? Integer.parseInt(x[i]) : 0;
            int yi = (i < y.length && y[i].length() > 0) ? Integer.parseInt(y[i]) : 0;
            if (xi != yi) return xi - yi;
        }
        return 0;
    }

    /* ---------------- 更新源设置 ---------------- */

    public static void setSource(Context c, String src) {
        try {
            c.getSharedPreferences(PREF, 0).edit()
                    .putString(PREF_SOURCE, src == null ? "" : src.trim()).apply();
            clearSkipped(c);
        } catch (Throwable ignored) { }
    }

    /** smali 桥接里用的名字，等同于 setSource */
    public static void setManifestUrl(Context c, String src) { setSource(c, src); }

    public static String customSource(Context c) {
        try {
            String u = c.getSharedPreferences(PREF, 0).getString(PREF_SOURCE, null);
            return (u == null || u.trim().isEmpty()) ? null : u.trim();
        } catch (Throwable ignored) { return null; }
    }

    public static String skippedVersion(Context c) {
        try { return c.getSharedPreferences(PREF, 0).getString(PREF_SKIP, null); }
        catch (Throwable ignored) { return null; }
    }

    private static void setSkipped(Context c, String v) {
        try { c.getSharedPreferences(PREF, 0).edit().putString(PREF_SKIP, v).apply(); } catch (Throwable ignored) { }
    }

    private static void clearSkipped(Context c) {
        try { c.getSharedPreferences(PREF, 0).edit().remove(PREF_SKIP).apply(); } catch (Throwable ignored) { }
    }

    /** owner/repo → GitHub(1)；http(s) 清单 → 2；其他 → -1 */
    private static int parseSource(String s) {
        if (s == null) return -1;
        s = s.trim();
        if (s.startsWith("github:")) s = s.substring(7).trim();   // 内部标记，先剥掉
        if (s.matches("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")) return 1;
        if (s.contains("api.github.com")) return 1;
        if (s.startsWith("http://") || s.startsWith("https://")) return 2;
        return -1;
    }

    /* ---------------- 检查更新 ---------------- */

    private static final class Info {
        int code = 0;          // 0 = 未知，只能比版本名
        String name = "";
        String url = "";
        String notes = "";
        String sha = "";
        String source = "";
        long size = 0;
        java.util.ArrayList<String> urls = new java.util.ArrayList<String>();
    }

    private static volatile String lastResult = "";

    public static String lastCheckResult() { return lastResult; }

    private static void note(String s) { lastResult = s; }

    public static void check(final Activity act, final boolean manual) {
        if (act == null || act.isFinishing()) return;
        if (busy) { if (manual) toast(act, "正在检查中…（上一次还没结束）"); return; }
        busy = true;
        if (manual) toast(act, "正在检查更新…");
        note("开始检查（" + (manual ? "手动" : "自动") + "）");

        new Thread(new Runnable() {
            public void run() {
                Info info = new Info();
                StringBuilder why = new StringBuilder();
                boolean ok = false;
                Throwable crash = null;
                try {
                    String custom = customSource(act);
                    if (custom != null) {
                        ok = load(act, custom, info, why);
                        // 自定义源挂了就自动回落 GitHub，别把用户困在旧地址上
                        if (!ok) {
                            why.append("自定义源失败，改用 GitHub 默认源；");
                            ok = load(act, "github:" + DEFAULT_REPO, info, why);
                        }
                    } else {
                        ok = load(act, "github:" + DEFAULT_REPO, info, why);
                    }
                    if (!ok) {
                        for (String j : DEFAULT_JSON) {
                            if (load(act, j, info, why)) { ok = true; break; }
                        }
                    }
                } catch (Throwable t) {
                    crash = t;
                }
                final boolean found = ok;
                final Throwable ex = crash;
                final String err = why.toString();
                final Info fin = info;
                try {
                    ui().post(new Runnable() {
                        public void run() {
                            busy = false;
                            if (act.isFinishing()) return;
                            try {
                                if (ex != null) {
                                    note("检查异常：" + ex);
                                    if (manual) showFail(act, "检查过程异常：" + ex);
                                    return;
                                }
                                if (!found) {
                                    note("检查失败：" + err);
                                    if (manual) showFail(act, err);
                                    return;
                                }
                                note("拿到远端 v" + fin.name + "（" + fin.code + "）");
                                onInfo(act, fin, manual);
                            } catch (Throwable t2) {
                                note("界面异常：" + t2);
                                busy = false;
                            }
                        }
                    });
                } catch (Throwable t3) {
                    busy = false;
                    note("调度异常：" + t3);
                }
            }
        }, "ml73-apk-check").start();
    }

    private static void onInfo(Activity act, Info info, boolean manual) {
        int mine = versionCode(act);
        String myName = versionName(act);

        boolean newer;
        if (info.code > 0) newer = info.code > mine;
        else newer = compareVersion(info.name, myName) > 0;

        if (!newer) {
            clearSkipped(act);
            if (manual) {
                msgDialog(act, "已是最新版本",
                        "当前 v" + myName + "（" + mine + "）就是最新版。\n\n更新源：" + info.source
                                + "\n\n（长按这段文字可复制更新源）", info.source)
                        .setPositiveButton("好", null)
                        .show();
            }
            return;
        }

        String skip = skippedVersion(act);
        boolean isSkipped = skip != null
                && (skip.equals(info.name) || (info.code > 0 && skip.equals(String.valueOf(info.code))));

        if (isSkipped) {
            if (!manual) return;
            msgDialog(act, "已跳过 v" + info.name,
                    "你之前选择跳过这个版本。\n\n"
                            + (info.notes.isEmpty() ? "" : info.notes + "\n\n")
                            + "更新源：" + info.source, info.source)
                    .setPositiveButton("恢复更新", new DialogInterface.OnClickListener() {
                        public void onClick(DialogInterface d, int w) {
                            clearSkipped(act);
                            check(act, true);
                        }
                    })
                    .setNegativeButton("知道了", null)
                    .show();
            return;
        }

        if (downloadedCode(act) == info.code && info.code > 0) {
            msgDialog(act, "新版本 v" + info.name + " 已下载",
                    "空闲时已经帮你下好了（" + humanSize(info.size) + "）。\n\n直接安装即可，存档不会丢。",
                    info.url)
                    .setPositiveButton("立即安装", new DialogInterface.OnClickListener() {
                        public void onClick(DialogInterface d, int w) { installDownloaded(act); }
                    })
                    .setNegativeButton("重新下载", new DialogInterface.OnClickListener() {
                        public void onClick(DialogInterface d, int w) {
                            clearDownloaded(act);
                            download(act, info, null);
                        }
                    })
                    .setNeutralButton("稍后", null)
                    .show();
            return;
        }

        showUpdate(act, info, mine, myName);
    }

    private static String humanSize(long n) {
        if (n >= 1024L * 1024L) return String.format("%.1f MB", n / 1024.0 / 1024.0);
        if (n > 0) return String.format("%.0f KB", n / 1024.0);
        return "未知";
    }

    /** 0 = 加速线路 1，1 = 加速线路 2，2 = GitHub 直连 */
    private static String lineUrl(String url, int i) {
        if (i >= 0 && i < MIRRORS.length) return MIRRORS[i] + url;
        return url;
    }

    private static void showUpdate(final Activity act, final Info info, int mine, String myName) {
        String title = "发现新版本 v" + (info.name.isEmpty() ? "?" : info.name);

        LinearLayout root = new LinearLayout(act);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(act, 18);
        root.setPadding(pad, dp(act, 4), pad, dp(act, 4));

        TextView head = new TextView(act);
        head.setTextSize(13f);
        head.setTextColor(0xFF52606D);
        head.setText("当前 v" + myName + "（" + mine + "） → v" + info.name
                + (info.code > 0 ? "（" + info.code + "）" : "")
                + "\n更新包大小：约 " + humanSize(info.size)
                + "\n更新源：" + info.source
                + "\n覆盖安装即可，存档不会丢。");
        root.addView(head);

        TextView notes = new TextView(act);
        notes.setTextSize(14f);
        notes.setTextColor(0xFF1F2933);
        notes.setTextIsSelectable(true);
        notes.setMaxLines(10);
        notes.setMovementMethod(new android.text.method.ScrollingMovementMethod());
        notes.setText(info.notes.isEmpty() ? "（这个版本没有填更新说明）" : info.notes);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(act, 10);
        root.addView(notes, lp);

        TextView lab = new TextView(act);
        lab.setTextSize(13f);
        lab.setTextColor(0xFF52606D);
        lab.setText("下载线路（慢就换一条）");
        LinearLayout.LayoutParams lp2 = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp2.topMargin = dp(act, 12);
        root.addView(lab, lp2);

        final AlertDialog[] holder = new AlertDialog[1];
        java.util.ArrayList<String> lines = new java.util.ArrayList<>();
        java.util.ArrayList<String> labels = new java.util.ArrayList<>();
        for (String u : info.urls) {
            if (u.contains("jsdelivr.net")) lines.add(u);
            else if (u.contains("github.com")) lines.add(u);
        }
        if (lines.isEmpty()) {
            lines.add(MIRRORS[0] + info.url);
            lines.add(MIRRORS[1] + info.url);
            lines.add(info.url);
        }
        int n = 0;
        for (String u : lines) {
            n++;
            String host = u.contains("//") ? u.substring(u.indexOf("//") + 2) : u;
            host = host.substring(0, host.indexOf("/") < 0 ? host.length() : host.indexOf("/"));
            String name;
            if (host.contains("gcore")) name = "jsDelivr gcore";
            else if (host.contains("fastly")) name = "jsDelivr fastly";
            else if (host.contains("cdn.jsdelivr")) name = "jsDelivr cdn";
            else if (host.contains("gh-proxy")) name = "gh-proxy";
            else if (host.contains("ghfast")) name = "ghfast";
            else name = "GitHub 直连";
            labels.add("线路 " + n + " · " + name + (n == 1 ? "（推荐）" : ""));
        }
        for (int i = 0; i < lines.size() && i < 4; i++) {
            final String target = lines.get(i);
            Button b = new Button(act);
            b.setAllCaps(false);
            b.setText(labels.get(i));
            b.setOnClickListener(new android.view.View.OnClickListener() {
                public void onClick(android.view.View v) {
                    try { if (holder[0] != null) holder[0].dismiss(); } catch (Throwable ignored) { }
                    download(act, info, target);
                }
            });
            root.addView(b);
        }

        AlertDialog dlg = new AlertDialog.Builder(act)
                .setTitle(title)
                .setView(root)
                .setNegativeButton("稍后", null)
                .setNeutralButton("跳过此版本", new DialogInterface.OnClickListener() {
                    public void onClick(DialogInterface d, int w) {
                        setSkipped(act, info.name.isEmpty() ? String.valueOf(info.code) : info.name);
                        toast(act, "已跳过 v" + info.name + "，自动检查不再提示");
                    }
                })
                .create();
        holder[0] = dlg;
        dlg.show();
    }

    private static void showFail(final Activity act, String err) {
        String src = customSource(act);
        String where = src != null ? src : DEFAULT_REPO;
        msgDialog(act, "检查更新失败",
                "没能拿到更新信息。\n\n更新源：" + where
                        + "\n\n可能的原因：\n"
                        + "· 网络不通 / 访问不了 GitHub\n"
                        + "· 仓库还没建，或者还没发 Release\n"
                        + "· update.json 不在那个地址上\n\n"
                        + "可以点「更新源设置」换成你自己的地址。"
                        + (err == null || err.isEmpty() ? "" : "\n\n详细：" + err), where)
                .setPositiveButton("好", null)
                .show();
    }

    /* ---------------- 取更新信息 ---------------- */

    private static boolean load(Context ctx, String src, Info info, StringBuilder why) {
        try {
            int kind = parseSource(src);
            if (kind < 0) { why.append("地址格式不认识；"); return false; }
            if (kind == 1) {
                String repo = src.startsWith("github:") ? src.substring(7) : src;
                if (src.contains("api.github.com")) repo = repoFromApiUrl(src);
                return loadGithub(ctx, repo, info, why);
            }
            return loadManifest(ctx, src, info, why);
        } catch (Throwable t) {
            why.append(t.getMessage() == null ? t.toString() : t.getMessage()).append("；");
            return false;
        }
    }

    private static String repoFromApiUrl(String url) {
        int i = url.indexOf("/repos/");
        if (i < 0) return url;
        String rest = url.substring(i + 7);
        int q = rest.indexOf('?');
        if (q >= 0) rest = rest.substring(0, q);
        String[] parts = rest.split("/");
        return parts.length >= 2 ? parts[0] + "/" + parts[1] : rest;
    }

    private static boolean loadGithub(Context ctx, String repo, Info info, StringBuilder why) {
        String direct = "https://github.com/" + repo + "/releases/latest/download/update.json";
        String api = "https://api.github.com/repos/" + repo + "/releases/latest";

        // 1) 先试 GitHub API（通的时候最快，0.5s 左右）
        JSONObject rel = fetchJson(ctx, bust(api), 6000);
        if (rel != null) {
            preferMirror = false;
            String tag = rel.optString("tag_name", "");
            info.name = tag.replaceFirst("^[vV]", "");
            info.notes = rel.optString("body", "");
            info.source = "GitHub " + repo + " · " + tag;
            String apkUrl = null, manifestUrl = null;
            JSONArray assets = rel.optJSONArray("assets");
            if (assets != null) {
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject a = assets.optJSONObject(i);
                    if (a == null) continue;
                    String n = a.optString("name", "");
                    String u = a.optString("browser_download_url", "");
                    if (n.toLowerCase().endsWith(".apk") && apkUrl == null) {
                        apkUrl = u;
                        info.size = a.optLong("size", 0);
                    }
                    if (n.equalsIgnoreCase("update.json")) manifestUrl = u;
                }
            }
            if (apkUrl != null && !apkUrl.isEmpty()) {
                info.url = apkUrl;
                if (manifestUrl != null && !manifestUrl.isEmpty()) {
                    mergeManifest(info, fetchJson(ctx, bust(manifestUrl), 8000));
                }
                return true;
            }
            why.append("Release 里没有 .apk 附件；");
        }

        // 2) API 不通：走「latest/download/update.json」——先镜像再直连，单次最多 8 秒
        java.util.ArrayList<String> urls = new java.util.ArrayList<>();
        for (String m : MIRRORS) urls.add(m + direct);
        urls.add(direct);
        for (String u : urls) {
            JSONObject m0 = fetchJsonOnce(ctx, bust(u), 8000);
            if (m0 != null && !m0.optString("url", "").isEmpty()) {
                preferMirror = u.startsWith("https://github.com/") ? false : true;
                applyManifest(m0, info, (preferMirror ? "GitHub " + repo + "（镜像）" : "GitHub " + repo + "（直链）"));
                return true;
            }
        }
        // 3) 最后兜底：镜像上的 API、jsDelivr 的 @main 清单（有缓存，但总比没有强）
        java.util.ArrayList<String> extra = new java.util.ArrayList<>();
        for (String m : MIRRORS) extra.add(m + api);
        for (String host : new String[]{"gcore.jsdelivr.net", "fastly.jsdelivr.net", "cdn.jsdelivr.net"})
            extra.add("https://" + host + "/gh/" + repo + "@main/update.json");
        for (String u : extra) {
            JSONObject rel2 = fetchJsonOnce(ctx, u, 8000);
            if (rel2 == null) continue;
            if (rel2.has("tag_name")) {          // 镜像返回的 API 结构
                continue;
            }
            if (!rel2.optString("url", "").isEmpty()) {
                applyManifest(rel2, info, "GitHub " + repo + "（备用通道）");
                return true;
            }
        }
        why.append("GitHub ").append(repo).append(" 没有 Release 或访问失败；");
        return false;
    }

    private static void mergeManifest(Info info, JSONObject m) {
        if (m == null) return;
        int c = m.optInt("versionCode", 0);
        if (c > 0) info.code = c;
        String n = m.optString("versionName", "");
        if (!n.isEmpty()) info.name = n;
        String sh = m.optString("sha256", "");
        if (!sh.isEmpty()) info.sha = sh;
        long sz = m.optLong("size", 0);
        if (sz > 0) info.size = sz;
        String nt = m.optString("notes", "");
        if (!nt.isEmpty()) info.notes = nt;
        JSONArray arr = m.optJSONArray("urls");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String u = arr.optString(i, "");
                if (!u.isEmpty() && !info.urls.contains(u)) info.urls.add(u);
            }
        }
        if (!info.url.isEmpty() && !info.urls.contains(info.url)) info.urls.add(0, info.url);
    }

    private static void applyManifest(JSONObject m, Info info, String source) {
        String u = m.optString("url", "");
        if (!u.isEmpty()) info.url = u;
        info.source = source;
        mergeManifest(info, m);
    }

    private static boolean loadManifest(Context ctx, String url, Info info, StringBuilder why) {
        JSONObject m = fetchJson(ctx, url, 6000);
        if (m == null) { why.append("清单 ").append(url).append(" 读不到；"); return false; }
        info.code = m.optInt("versionCode", 0);
        info.name = m.optString("versionName", "");
        info.url = m.optString("url", "");
        info.notes = m.optString("notes", "");
        info.sha = m.optString("sha256", "");
        info.source = url;
        info.size = m.optLong("size", 0);
        if (info.url.isEmpty()) { why.append("清单里没有 apk 地址；"); return false; }
        return true;
    }

    private static JSONObject fetchJson(Context ctx, String url, int timeout) {
        for (String candidate : candidates(url)) {
            JSONObject j = fetchJsonOnce(ctx, candidate, timeout);
            if (j != null) return j;
        }
        return null;
    }

    private static JSONObject fetchJsonOnce(Context ctx, String url, int timeout) {
        HttpURLConnection c = null;
        try {
            URL u = new URL(url);
            c = (HttpURLConnection) u.openConnection(proxyOf(ctx));
            c.setConnectTimeout(timeout);
            c.setReadTimeout(timeout);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", "73ML-Updater");
            c.setRequestProperty("Accept", "application/vnd.github+json, application/json");
            c.setRequestProperty("Cache-Control", "no-cache");
            if (c.getResponseCode() != 200) return null;
            InputStream in = c.getInputStream();
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            in.close();
            return new JSONObject(new String(bos.toByteArray(), "UTF-8"));
        } catch (Throwable t) {
            return null;
        } finally {
            if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
        }
    }


    /* ---------------- 代理订阅 ---------------- */

    private static String fetchText(Context ctx, String url, int timeout) {
        for (String candidate : candidates(url)) {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(candidate).openConnection(proxyOf(ctx));
                c.setConnectTimeout(Math.min(timeout, 10000));
                c.setReadTimeout(timeout);
                c.setInstanceFollowRedirects(true);
                c.setRequestProperty("User-Agent", "73ML-Updater");
                if (c.getResponseCode() != 200) continue;
                InputStream in = c.getInputStream();
                java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
                in.close();
                String t = new String(bos.toByteArray(), "UTF-8");
                if (!t.isEmpty()) return t;
            } catch (Throwable ignored) {
            } finally {
                if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
            }
        }
        return null;
    }

    private static String b64(String s) {
        try {
            byte[] d = android.util.Base64.decode(s, android.util.Base64.DEFAULT);
            return new String(d, "UTF-8");
        } catch (Throwable t) {
            return null;
        }
    }

    /** 从订阅内容里挑出 App 能用的节点（http / socks5），返回 JSON 数组字符串 */
    public static String subscriptionNodes(Context ctx, String subUrl) {
        String body = fetchText(ctx, subUrl, 15000);
        StringBuilder err = new StringBuilder();
        if (body == null) {
            return "[{\"error\":\"订阅拉取失败（网络或代理不通）\"}]";
        }
        String text = body.trim();
        if (!text.contains("://") && !text.contains("proxies")) {
            String dec = b64(text.replaceAll("\\s", ""));
            if (dec != null) text = dec;
        }
        java.util.ArrayList<String[]> nodes = new java.util.ArrayList<>();
        // 1) URI 列表：http://h:p  socks5://h:p
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("(?i)(https?|socks5?)://([^\\s:/@]+):(\\d{1,5})")
                .matcher(text);
        while (m.find()) {
            String type = m.group(1).toLowerCase();
            if (type.startsWith("socks")) type = "socks";
            else type = "http";
            nodes.add(new String[]{type, m.group(2), m.group(3), m.group(2) + ":" + m.group(3)});
        }
        // 2) Clash YAML：proxies: 下的 type/server/port/name
        if (text.contains("server:") || text.contains("type:")) {
            String[] lines = text.split("\\r?\\n");
            String type = null, server = null, port = null, name = null;
            for (String raw : lines) {
                String ln = raw.trim();
                if (ln.startsWith("- ")) { type = server = port = name = null; ln = ln.substring(2).trim(); }
                int c = ln.indexOf(':');
                if (c < 0) continue;
                String k = ln.substring(0, c).trim().toLowerCase();
                String v = ln.substring(c + 1).trim().replaceAll("^[\"']|[\"']$", "");
                if (k.equals("type")) type = v;
                else if (k.equals("server")) server = v;
                else if (k.equals("port")) port = v;
                else if (k.equals("name")) name = v;
                if (type != null && server != null && port != null) {
                    String t2 = type.toLowerCase();
                    if (t2.equals("socks5") || t2.equals("socks")) t2 = "socks";
                    else if (t2.equals("http") || t2.equals("https")) t2 = "http";
                    else { type = null; continue; }
                    nodes.add(new String[]{t2, server, port, (name == null ? server : name) + " (" + t2 + ")"});
                    type = null;
                }
            }
        }
        if (nodes.isEmpty()) err.append("没找到 http/socks5 节点（ss/vmess/trojan 这类协议 App 用不了）");
        StringBuilder out = new StringBuilder("[");
        int n = 0;
        java.util.HashSet<String> seen = new java.util.HashSet<>();
        for (String[] x : nodes) {
            String key = x[0] + "://" + x[1] + ":" + x[2];
            if (!seen.add(key)) continue;
            if (n++ > 0) out.append(',');
            out.append("{\"type\":\"").append(x[0]).append("\",\"host\":\"").append(x[1])
               .append("\",\"port\":\"").append(x[2]).append("\",\"name\":\"")
               .append(x[3].replace("\"", "'")).append("\",\"addr\":\"")
               .append(x[0].equals("socks") ? "socks5://" : "").append(x[1]).append(":").append(x[2]).append("\"}");
            if (n >= 20) break;
        }
        out.append("]");
        if (n == 0 && err.length() > 0) return "[{\"error\":\"" + err + "\"}]";
        return out.toString();
    }

    /* ---------------- 静默下载（空闲时） ---------------- */

    public static void downloadQuiet(final Activity act) {
        if (!canInstall(act)) return;
        if (downloadedCode(act) > 0) return;          // 已经下过了，别重复
        new Thread(new Runnable() {
            public void run() {
                try {
                    Info info = new Info();
                    StringBuilder why = new StringBuilder();
                    String custom = customSource(act);
                    boolean ok = custom != null ? load(act, custom, info, why)
                            : load(act, "github:" + DEFAULT_REPO, info, why);
                    if (!ok && custom != null) ok = load(act, "github:" + DEFAULT_REPO, info, why);
                    if (!ok) return;

                    int mine = versionCode(act);
                    boolean newer = info.code > 0 ? info.code > mine
                            : compareVersion(info.name, versionName(act)) > 0;
                    if (!newer) return;

                    String skip = skippedVersion(act);
                    if (skip != null && (skip.equals(info.name) || skip.equals(String.valueOf(info.code)))) return;

                    File f = new File(act.getCacheDir(), APK_NAME);
                    if (f.exists() && f.length() > 0) f.delete();
                    downloadTo(act, info, null, f, null);
                    if (!f.exists() || f.length() < 1024) return;
                    setDownloaded(act, info.name, info.code);
                    note("空闲时已下载 v" + info.name);
                    toast(act, "新版本 v" + info.name + " 已在后台下载好，点「检查 APK 更新」可直接安装");
                } catch (Throwable t) {
                    note("空闲下载失败：" + t);
                }
            }
        }, "ml73-quiet").start();
    }

    /** 已下好的安装包（版本号匹配才认） */
    public static int downloadedCode(Context c) {
        try {
            File f = new File(c.getCacheDir(), APK_NAME);
            if (!f.exists() || f.length() < 1024) return 0;
            return c.getSharedPreferences(PREF, 0).getInt("downloaded_code", 0);
        } catch (Throwable ignored) { return 0; }
    }

    /** 直接安装已经下好的包 */
    public static void installDownloaded(final Activity act) {
        try {
            File f = new File(act.getCacheDir(), APK_NAME);
            if (!f.exists() || f.length() < 1024) { toast(act, "还没有下载好的安装包"); return; }
            install(act, f);
        } catch (Throwable t) {
            toast(act, "安装失败：" + t.getMessage());
        }
    }

    public static void clearDownloaded(Context c) {
        try {
            File f = new File(c.getCacheDir(), APK_NAME);
            if (f.exists()) f.delete();
            c.getSharedPreferences(PREF, 0).edit().remove("downloaded").remove("downloaded_code").apply();
        } catch (Throwable ignored) { }
    }

    public static void setDownloaded(Context c, String name, int code) {
        try { c.getSharedPreferences(PREF, 0).edit().putString("downloaded", name).putInt("downloaded_code", code).apply(); } catch (Throwable ignored) { }
    }

    public static String downloadedName(Context c) {
        try { return c.getSharedPreferences(PREF, 0).getString("downloaded", null); } catch (Throwable ignored) { return null; }
    }

    /* ---------------- 轻量更新：只换页面，不重装 APK ---------------- */

    /**
     * 把新的页面写进 cache/web/index.html（原生层下次加载优先用它）。
     * 只做基本合法性检查，避免写坏导致打不开。
     */
    public static boolean installPage(Context c, String html) {
        try {
            if (html == null || html.length() < 5000) return false;
            if (html.indexOf("73ML") < 0 && html.indexOf("73ml") < 0) return false;
            if (html.indexOf("<html") < 0 && html.indexOf("<!DOCTYPE") < 0) return false;
            File dir = new File(c.getCacheDir(), "web");
            if (!dir.exists()) dir.mkdirs();
            File out = new File(dir, "index.html");
            File tmp = new File(dir, "index.tmp");
            FileOutputStream os = new FileOutputStream(tmp);
            os.write(html.getBytes("UTF-8"));
            os.flush();
            os.close();
            if (out.exists()) out.delete();
            if (!tmp.renameTo(out)) {
                // rename 失败就退化成直接写
                FileOutputStream os2 = new FileOutputStream(out);
                os2.write(html.getBytes("UTF-8"));
                os2.close();
                tmp.delete();
            }
            try { c.getSharedPreferences(PREF, 0).edit().putString("page_ver", "").apply(); } catch (Throwable ignored) { }
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /** 当前页面补丁版本（记录在 prefs） */
    public static String pageVersion(Context c) {
        try { return c.getSharedPreferences(PREF, 0).getString("page_ver", "") ; } catch (Throwable ignored) { return ""; }
    }

    public static void setPageVersion(Context c, String v) {
        try { c.getSharedPreferences(PREF, 0).edit().putString("page_ver", v == null ? "" : v).apply(); } catch (Throwable ignored) { }
    }

    /* ---------------- 设备码（比 IP 稳定，用来做授权） ---------------- */

    /**
     * 生成一个稳定的设备码：ANDROID_ID + 首次安装时生成的随机 UUID，取 SHA-256 前 12 位。
     * 同一台设备重装前不变；换设备会变。只用于授权，不上传。
     */
    public static String deviceCode(Context c) {
        try {
            String aid = "";
            try {
                aid = android.provider.Settings.Secure.getString(
                        c.getContentResolver(), android.provider.Settings.Secure.ANDROID_ID);
            } catch (Throwable ignored) { }
            android.content.SharedPreferences p = c.getSharedPreferences(PREF, 0);
            String uid = p.getString("install_uuid", null);
            if (uid == null) {
                uid = java.util.UUID.randomUUID().toString();
                p.edit().putString("install_uuid", uid).apply();
            }
            String raw = (aid == null ? "" : aid) + "|" + uid + "|" + c.getPackageName();
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            byte[] h = md.digest(raw.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 6; i++) sb.append(String.format("%02X", h[i]));
            String hex = sb.toString();
            return hex.substring(0, 4) + "-" + hex.substring(4, 8) + "-" + hex.substring(8, 12);
        } catch (Throwable t) {
            return "UNKNOWN";
        }
    }

    /* ---------------- 打开外部浏览器 ---------------- */

    public static void openExternal(Context c, String url) {
        try {
            if (url == null) return;
            String u = url.trim();
            if (u.isEmpty()) return;
            // 不再限定 http(s)：mailto: / tel: / intent: 都要能交给系统，
            // 之前这里直接 return，导致「邮件 App 打不开」。
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(u));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
            try { DiagLog.w(c, "openExternal", u.length() > 120 ? u.substring(0, 120) : u); } catch (Throwable ignored) { }
        } catch (Throwable t) {
            try { DiagLog.w(c, "openExternal-fail", t); } catch (Throwable ignored) { }
            toast(c, "没有能打开这个链接的应用（" + t.getClass().getSimpleName() + "）");
        }
    }

    /** 分享到其它 App，但把收件人填进「收件人」字段（不是正文里） */
    public static void shareMail(Context c, String to, String subject, String body) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("text/plain");
            if (to != null && to.length() > 0) {
                i.putExtra(Intent.EXTRA_EMAIL, new String[]{to});
            }
            if (subject != null) i.putExtra(Intent.EXTRA_SUBJECT, subject);
            i.putExtra(Intent.EXTRA_TEXT, body == null ? "" : body);
            Intent chooser = Intent.createChooser(i, "发送到…");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(chooser);
            try { DiagLog.w(c, "shareMail", String.valueOf(to)); } catch (Throwable ignored) { }
        } catch (Throwable t) {
            try { DiagLog.w(c, "shareMail-fail", t); } catch (Throwable ignored) { }
            toast(c, "分享失败：" + t.getMessage());
        }
    }

    /** 系统分享面板：发到邮件 / QQ / 微信都行，比 mailto 稳 */
    public static void shareText(Context c, String subject, String text) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("text/plain");
            if (subject != null) i.putExtra(Intent.EXTRA_SUBJECT, subject);
            i.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
            Intent chooser = Intent.createChooser(i, subject == null ? "分享到…" : subject);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(chooser);
            try { DiagLog.w(c, "shareText", String.valueOf(subject)); } catch (Throwable ignored) { }
        } catch (Throwable t) {
            try { DiagLog.w(c, "shareText-fail", t); } catch (Throwable ignored) { }
            toast(c, "分享失败：" + t.getMessage());
        }
    }

    /* ---------------- 通用网络（社区用） ---------------- */

    public static String netGet(Context c, String url) {
        String t = fetchText(c, url, 15000);
        return t == null ? "" : t;
    }

    /** 带令牌的 GET（校验管理员身份用） */
    public static String netGetAuth(Context c, String url, String token) {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(url).openConnection(proxyOf(c));
            con.setConnectTimeout(12000);
            con.setReadTimeout(20000);
            con.setInstanceFollowRedirects(true);
            con.setRequestProperty("Accept", "application/vnd.github+json");
            con.setRequestProperty("User-Agent", "73ML-Community");
            if (token != null && !token.isEmpty()) con.setRequestProperty("Authorization", "Bearer " + token);
            int code = con.getResponseCode();
            InputStream in = code >= 400 ? con.getErrorStream() : con.getInputStream();
            if (in == null) return "HTTP " + code;
            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            in.close();
            return new String(bos.toByteArray(), "UTF-8");
        } catch (Throwable t) {
            return "ERR " + t.getClass().getSimpleName();
        } finally {
            if (con != null) try { con.disconnect(); } catch (Throwable ignored) { }
        }
    }

    /**
     * 异步网络：在后台线程发请求，完成后用 evaluateJavascript 回调页面。
     * 必须异步——同步调用会把 WebView 的 UI 线程堵住（表现为点一下卡死十几秒）。
     */
    public static void netAsync(final Context c, final android.webkit.WebView wv, final String spec) {
        new Thread(new Runnable() {
            public void run() {
                String id = "", out;
                try {
                    JSONObject o = new JSONObject(spec == null ? "{}" : spec);
                    id = o.optString("id", "");
                    String method = o.optString("method", "GET");
                    String url = o.optString("url", "");
                    String token = o.optString("token", "");
                    String body = o.optString("body", "");
                    String hName = o.optString("hName", "");
                    String hValue = o.optString("hValue", "");
                    out = request(c, method.isEmpty() ? "GET" : method, url, token, body,
                            hName.isEmpty() ? null : hName, hValue.isEmpty() ? null : hValue);
                } catch (Throwable t) {
                    out = "ERR " + t.getClass().getSimpleName();
                }
                final String text = out == null ? "" : out;
                try {
                    final String js = "window.__ml73Net&&window.__ml73Net("
                            + JSONObject.quote(id) + "," + JSONObject.quote(text) + ")";
                    if (wv != null) {
                        wv.post(new Runnable() {
                            public void run() {
                                try { wv.evaluateJavascript(js, null); } catch (Throwable ignored) { }
                            }
                        });
                    }
                } catch (Throwable ignored) { }
            }
        }, "ml73-net").start();
    }

    /** 带自定义请求头的 GET / POST（授权服务器用 X-Admin-Secret） */
    public static String netGetHeader(Context c, String url, String name, String value) {
        return request(c, "GET", url, null, null, name, value);
    }

    public static String netPostHeader(Context c, String url, String name, String value, String body) {
        return request(c, "POST", url, null, body, name, value);
    }

    /** PUT（更新仓库文件用） */
    public static String netPut(Context c, String url, String token, String jsonBody) {
        return request(c, "PUT", url, token, jsonBody);
    }

    public static String netPost(Context c, String url, String token, String jsonBody) {
        return request(c, "POST", url, token, jsonBody);
    }

    private static String request(Context c, String method, String url, String token, String jsonBody) {
        return request(c, method, url, token, jsonBody, null, null);
    }

    private static String request(Context c, String method, String url, String token, String jsonBody,
                                  String hName, String hValue) {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(url).openConnection(proxyOf(c));
            con.setRequestMethod(method);
            con.setConnectTimeout(12000);
            con.setReadTimeout(20000);
            con.setDoOutput(true);
            con.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            con.setRequestProperty("Accept", "application/vnd.github+json");
            con.setRequestProperty("User-Agent", "73ML-Community");
            if (token != null && !token.isEmpty()) con.setRequestProperty("Authorization", "Bearer " + token);
            if (hName != null && hValue != null) con.setRequestProperty(hName, hValue);
            if (jsonBody != null && !"GET".equals(method)) {
                byte[] out = jsonBody.getBytes("UTF-8");
                con.setFixedLengthStreamingMode(out.length);
                java.io.OutputStream os = con.getOutputStream();
                os.write(out);
                os.close();
            }
            int code = con.getResponseCode();
            InputStream in = code >= 400 ? con.getErrorStream() : con.getInputStream();
            if (in == null) return "HTTP " + code;
            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            in.close();
            return new String(bos.toByteArray(), "UTF-8");
        } catch (Throwable t) {
            return "ERR " + t.getClass().getSimpleName();
        } finally {
            if (con != null) try { con.disconnect(); } catch (Throwable ignored) { }
        }
    }

    /* ---------------- 测线路 ---------------- */

    public static void testLines(final Activity act) {
        toast(act, "正在测试各条下载线路…");
        new Thread(new Runnable() {
            public void run() {
                final StringBuilder sb = new StringBuilder();
                Info info = new Info();
                StringBuilder why = new StringBuilder();
                String custom = customSource(act);
                boolean ok = custom != null ? load(act, custom, info, why)
                        : load(act, "github:" + DEFAULT_REPO, info, why);
                if (!ok || info.url.isEmpty()) {
                    final String msg = "先拿不到版本信息，测不了下载：\n" + why
                            + "\n\n代理：" + (proxyString(act) == null ? "未设置" : proxyString(act));
                    ui().post(new Runnable() {
                        public void run() {
                            msgDialog(act, "测线路失败", msg, null).setPositiveButton("好", null).show();
                        }
                    });
                    return;
                }
                sb.append("版本 v").append(info.name).append("，包大小 ").append(humanSize(info.size))
                        .append("\n代理：").append(proxyString(act) == null ? "未设置" : proxyString(act))
                        .append("\n\n");
                java.util.List<String> order = downloadOrder(info, info.url);
                int idx = 0;
                for (String u : order) {
                    idx++;
                    String label = u.contains("gcore") ? "jsDelivr gcore"
                            : u.contains("fastly") ? "jsDelivr fastly"
                            : u.contains("cdn.jsdelivr") ? "jsDelivr cdn"
                            : u.contains("gh-proxy") ? "gh-proxy 镜像"
                            : u.contains("ghfast") ? "ghfast 镜像"
                            : "GitHub 直连";
                    long t0 = System.currentTimeMillis();
                    String r;
                    try {
                        speedTest(act, u);
                        r = "✅ 通（" + (System.currentTimeMillis() - t0) + " ms）";
                    } catch (Throwable t) {
                        r = "❌ " + (t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage());
                    }
                    sb.append(label).append("：").append(r).append("\n");
                    if (idx >= 6) break;
                }
                final String msg = sb.toString();
                ui().post(new Runnable() {
                    public void run() {
                        msgDialog(act, "下载线路测试", msg, null).setPositiveButton("好", null).show();
                    }
                });
            }
        }, "ml73-line-test").start();
    }

    /** 只读前 256KB，够判断线路通不通 */
    private static void speedTest(Context ctx, String url) throws Exception {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection(proxyOf(ctx));
            c.setConnectTimeout(6000);
            c.setReadTimeout(8000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", "73ML-Updater");
            int code = c.getResponseCode();
            if (code != 200 && code != 206) throw new Exception("HTTP " + code);
            InputStream in = c.getInputStream();
            byte[] buf = new byte[16384];
            int got = 0, n;
            while (got < 256 * 1024 && (n = in.read(buf)) > 0) got += n;
            in.close();
            if (got < 1024) throw new Exception("只读到 " + got + "B");
        } finally {
            if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
        }
    }

    /* ---------------- 下载 + 安装 ---------------- */

    private static void download(final Activity act, final Info info, String firstUrl) {
        if (!canInstall(act)) return;

        final AlertDialog dlg = new AlertDialog.Builder(act)
                .setTitle("正在下载更新")
                .setMessage("0%")
                .setCancelable(false)
                .create();
        dlg.show();

        new Thread(new Runnable() {
            public void run() {
                File out = null;
                String err = null;
                try {
                    out = new File(act.getCacheDir(), APK_NAME);
                    downloadTo(act, info, firstUrl, out, dlg);
                    if (info.sha != null && !info.sha.trim().isEmpty()) {
                        String got = sha256(out);
                        if (!got.equalsIgnoreCase(info.sha.trim())) {
                            throw new Exception("校验不通过（sha256 不一致）");
                        }
                    }
                } catch (Throwable t) {
                    err = t.getMessage() == null ? t.toString() : t.getMessage();
                }
                final File f = out;
                final String e = err;
                ui().post(new Runnable() {
                    public void run() {
                        try { dlg.dismiss(); } catch (Throwable ignored) { }
                        if (f == null || e != null) {
                            msgDialog(act, "下载失败", e == null ? "未知原因" : e, info.url)
                                    .setPositiveButton("好", null)
                                    .show();
                            return;
                        }
                        install(act, f);
                    }
                });
            }
        }, "ml73-apk-download").start();
    }

    private static java.util.List<String> downloadOrder(Info info, String first) {
        java.util.ArrayList<String> out = new java.util.ArrayList<>();
        if (first != null && !first.isEmpty()) out.add(first);
        for (String u : info.urls) if (!out.contains(u)) out.add(u);
        if (!info.url.isEmpty() && !out.contains(info.url)) out.add(info.url);
        // 只给 github.com 的链接补镜像；jsDelivr 之类的 CDN 直接访问更快
        for (String u : new java.util.ArrayList<String>(out)) {
            if (!u.startsWith("https://github.com/") && !u.startsWith("https://api.github.com/")) continue;
            for (String m : MIRRORS) {
                String x = m + u;
                if (!out.contains(x)) out.add(x);
            }
        }
        return out;
    }

    private static void downloadTo(Context ctx, Info info, String url, File out, final AlertDialog dlg) throws Exception {
        Exception last = null;
        for (String candidate : downloadOrder(info, url)) {
            try {
                downloadOnce(ctx, candidate, out, dlg);
                return;
            } catch (Exception e) {
                last = e;
                try { if (out.exists()) out.delete(); } catch (Throwable ignored) { }
            }
        }
        if (last != null) throw last;
    }

    private static void downloadOnce(Context ctx, String url, File out, final AlertDialog dlg) throws Exception {
        HttpURLConnection c = null;
        InputStream in = null;
        FileOutputStream fos = null;
        try {
            URL u = new URL(url);
            c = (HttpURLConnection) u.openConnection(proxyOf(ctx));
            c.setConnectTimeout(5000);
            c.setReadTimeout(60000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", "73ML-Updater");
            int code = c.getResponseCode();
            if (code != 200) throw new Exception("HTTP " + code);
            long total = c.getContentLength();
            in = c.getInputStream();
            fos = new FileOutputStream(out);
            byte[] buf = new byte[16384];
            long done = 0;
            int n, lastPct = -1;
            while ((n = in.read(buf)) > 0) {
                fos.write(buf, 0, n);
                done += n;
                if (total > 0) {
                    final int pct = (int) (done * 100 / total);
                    if (pct != lastPct) {
                        lastPct = pct;
                        ui().post(new Runnable() {
                            public void run() {
                                try { dlg.setMessage(pct + "%"); } catch (Throwable ignored) { }
                            }
                        });
                    }
                }
            }
            fos.flush();
            if (out.length() < 1024 * 10) throw new Exception("下载到的文件太小，可能不是安装包");
        } finally {
            if (fos != null) try { fos.close(); } catch (Throwable ignored) { }
            if (in != null) try { in.close(); } catch (Throwable ignored) { }
            if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
        }
    }

    private static String sha256(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        FileInputStream in = new FileInputStream(f);
        try {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        } finally { in.close(); }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private static boolean canInstall(Activity act) {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                if (!act.getPackageManager().canRequestPackageInstalls()) {
                    Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + act.getPackageName()));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    act.startActivity(i);
                    toast(act, "请先允许「安装未知应用」，再点一次检查更新");
                    return false;
                }
            } catch (Throwable ignored) { }
        }
        return true;
    }

    private static void install(Activity act, File apk) {
        try {
            Uri uri = Uri.parse("content://" + ApkProvider.AUTHORITY + "/" + apk.getName());
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
            toast(act, "已调起安装程序");
        } catch (Throwable t) {
            toast(act, "调起安装失败：" + t.getMessage());
        }
    }
}
