package com.ml73.saveeditor;

import android.content.Context;
import android.content.SharedPreferences;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;

/**
 * 让任意悬浮控件可拖动：
 *  - 拖动时用 translationX/Y 移动（不影响原布局与 gravity）
 *  - 位置按 key 存进 SharedPreferences，下次启动恢复
 *  - 移动距离小于 touchSlop 视为点击，照常触发 OnClickListener
 */
public final class DragHelper {

    private DragHelper() { }

    public static void makeDraggable(final View v, Context ctx, final String key) {
        if (v == null) return;
        final SharedPreferences p = ctx.getSharedPreferences("ml73_drag", 0);
        final int slop = (int) (8 * ctx.getResources().getDisplayMetrics().density);

        // 恢复上次位置（等布局完成后再设，否则 getLeft 是 0）
        v.post(new Runnable() {
            public void run() {
                try {
                    v.setTranslationX(p.getFloat(key + "_x", 0f));
                    v.setTranslationY(p.getFloat(key + "_y", 0f));
                } catch (Throwable ignored) { }
            }
        });

        v.setOnTouchListener(new View.OnTouchListener() {
            float startRawX, startRawY, baseX, baseY;
            boolean moved;

            public boolean onTouch(View view, MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startRawX = e.getRawX();
                        startRawY = e.getRawY();
                        baseX = view.getTranslationX();
                        baseY = view.getTranslationY();
                        moved = false;
                        return true;

                    case MotionEvent.ACTION_MOVE: {
                        float dx = e.getRawX() - startRawX;
                        float dy = e.getRawY() - startRawY;
                        if (!moved && (Math.abs(dx) > slop || Math.abs(dy) > slop)) moved = true;
                        if (!moved) return true;
                        float nx = baseX + dx, ny = baseY + dy;
                        ViewParent par = view.getParent();
                        if (par instanceof ViewGroup) {
                            ViewGroup g = (ViewGroup) par;
                            int pw = g.getWidth(), ph = g.getHeight();
                            int l = view.getLeft(), t = view.getTop();
                            int w = view.getWidth(), h = view.getHeight();
                            float minX = -l, maxX = Math.max(minX, pw - w - l);
                            float minY = -t, maxY = Math.max(minY, ph - h - t);
                            nx = Math.max(minX, Math.min(maxX, nx));
                            ny = Math.max(minY, Math.min(maxY, ny));
                        }
                        view.setTranslationX(nx);
                        view.setTranslationY(ny);
                        return true;
                    }

                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if (moved) {
                            try {
                                p.edit()
                                        .putFloat(key + "_x", view.getTranslationX())
                                        .putFloat(key + "_y", view.getTranslationY())
                                        .apply();
                            } catch (Throwable ignored) { }
                        } else {
                            view.performClick();
                        }
                        return true;
                }
                return false;
            }
        });
    }
}
