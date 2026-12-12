.class public Lcom/ml73/saveeditor/OpenRunner;
.super Ljava/lang/Object;
.implements Ljava/lang/Runnable;

# JS 接口方法跑在 JavaBridge 后台线程，WebView.loadUrl 必须在 UI 线程调用，
# 否则抛 "A WebView method was called on thread 'JavaBridge'"。
# 这个 Runnable 负责把加载动作切回 UI 线程。

.field private final url:Ljava/lang/String;

.field private final wv:Landroid/webkit/WebView;


.method public constructor <init>(Landroid/webkit/WebView;Ljava/lang/String;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/ml73/saveeditor/OpenRunner;->wv:Landroid/webkit/WebView;

    iput-object p2, p0, Lcom/ml73/saveeditor/OpenRunner;->url:Ljava/lang/String;

    return-void
.end method


.method public run()V
    .locals 2

    :try_start_0
    iget-object v0, p0, Lcom/ml73/saveeditor/OpenRunner;->wv:Landroid/webkit/WebView;

    if-nez v0, :done

    iget-object v1, p0, Lcom/ml73/saveeditor/OpenRunner;->url:Ljava/lang/String;

    if-nez v1, :done

    invoke-virtual {v0, v1}, Landroid/webkit/WebView;->loadUrl(Ljava/lang/String;)V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0

    goto :done

    :catch_0
    move-exception v0

    :done
    return-void
.end method
