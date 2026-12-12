.class Lcom/ml73/saveeditor/MainActivity$3;
.super Landroid/webkit/WebViewClient;
.source "MainActivity.java"


# annotations
.annotation system Ldalvik/annotation/EnclosingMethod;
    value = Lcom/ml73/saveeditor/MainActivity;->onCreate(Landroid/os/Bundle;)V
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x0
    name = null
.end annotation


# instance fields
.field final synthetic this$0:Lcom/ml73/saveeditor/MainActivity;


# direct methods
.method constructor <init>(Lcom/ml73/saveeditor/MainActivity;)V
    .locals 0

    .line 177
    iput-object p1, p0, Lcom/ml73/saveeditor/MainActivity$3;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-direct {p0}, Landroid/webkit/WebViewClient;-><init>()V

    return-void
.end method


# virtual methods
.method public onPageFinished(Landroid/webkit/WebView;Ljava/lang/String;)V
    .locals 1

    .line 180
    invoke-super {p0, p1, p2}, Landroid/webkit/WebViewClient;->onPageFinished(Landroid/webkit/WebView;Ljava/lang/String;)V

    # 回到 App 自己的页面：退出内嵌浏览模式
    if-eqz p2, :ml73_no_reset

    const-string v0, "app.ml73.local"

    invoke-virtual {p2, v0}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v0

    if-eqz v0, :ml73_no_reset

    const/4 v0, 0x0

    sput-boolean v0, Lcom/ml73/saveeditor/MainActivity;->inAppNav:Z

    :ml73_no_reset
    .line 181
    iget-object p1, p0, Lcom/ml73/saveeditor/MainActivity$3;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {p1}, Lcom/ml73/saveeditor/MainActivity;->access$000(Lcom/ml73/saveeditor/MainActivity;)V

    .line 182
    return-void
.end method

.method public shouldInterceptRequest(Landroid/webkit/WebView;Landroid/webkit/WebResourceRequest;)Landroid/webkit/WebResourceResponse;
    .locals 3

    .line 186
    const-string p1, "utf-8"

    invoke-interface {p2}, Landroid/webkit/WebResourceRequest;->getUrl()Landroid/net/Uri;

    move-result-object p2

    .line 187
    if-eqz p2, :cond_4

    invoke-virtual {p2}, Landroid/net/Uri;->getHost()Ljava/lang/String;

    move-result-object v0

    if-eqz v0, :cond_4

    const-string v0, "app.ml73.local"

    invoke-virtual {p2}, Landroid/net/Uri;->getHost()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v0, v1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v0

    if-nez v0, :cond_0

    goto :goto_1

    .line 188
    :cond_0
    invoke-virtual {p2}, Landroid/net/Uri;->getPath()Ljava/lang/String;

    move-result-object p2

    .line 189
    if-eqz p2, :cond_3

    invoke-virtual {p2}, Ljava/lang/String;->length()I

    move-result v0

    if-eqz v0, :cond_3

    const-string v0, "/"

    invoke-virtual {v0, p2}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v1

    if-eqz v1, :cond_1

    goto :goto_0

    .line 190
    :cond_1
    invoke-virtual {p2, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v0

    if-eqz v0, :cond_2

    const/4 v0, 0x1

    invoke-virtual {p2, v0}, Ljava/lang/String;->substring(I)Ljava/lang/String;

    move-result-object p2

    .line 192
    :cond_2
    :try_start_0
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$3;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-virtual {v0}, Lcom/ml73/saveeditor/MainActivity;->getAssets()Landroid/content/res/AssetManager;

    move-result-object v0

    invoke-virtual {v0, p2}, Landroid/content/res/AssetManager;->open(Ljava/lang/String;)Ljava/io/InputStream;

    move-result-object v0

    .line 193
    new-instance v1, Landroid/webkit/WebResourceResponse;

    invoke-static {p2}, Lcom/ml73/saveeditor/MainActivity;->access$400(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p2

    invoke-direct {v1, p2, p1, v0}, Landroid/webkit/WebResourceResponse;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/io/InputStream;)V
    :try_end_0
    .catch Ljava/io/IOException; {:try_start_0 .. :try_end_0} :catch_0

    return-object v1

    .line 194
    :catch_0
    move-exception p2

    .line 195
    new-instance p2, Landroid/webkit/WebResourceResponse;

    new-instance v0, Ljava/io/ByteArrayInputStream;

    .line 196
    invoke-static {p1}, Ljava/nio/charset/Charset;->forName(Ljava/lang/String;)Ljava/nio/charset/Charset;

    move-result-object v1

    const-string v2, "404"

    invoke-virtual {v2, v1}, Ljava/lang/String;->getBytes(Ljava/nio/charset/Charset;)[B

    move-result-object v1

    invoke-direct {v0, v1}, Ljava/io/ByteArrayInputStream;-><init>([B)V

    const-string v1, "text/plain"

    invoke-direct {p2, v1, p1, v0}, Landroid/webkit/WebResourceResponse;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/io/InputStream;)V

    .line 195
    return-object p2

    .line 189
    :cond_3
    :goto_0
    iget-object p1, p0, Lcom/ml73/saveeditor/MainActivity$3;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {p1}, Lcom/ml73/saveeditor/MainActivity;->access$300(Lcom/ml73/saveeditor/MainActivity;)Landroid/webkit/WebResourceResponse;

    move-result-object p1

    return-object p1

    .line 187
    :cond_4
    :goto_1
    const/4 p1, 0x0

    return-object p1
.end method

.method public shouldOverrideUrlLoading(Landroid/webkit/WebView;Landroid/webkit/WebResourceRequest;)Z
    .locals 3

    # http/https 一律在 App 内加载，不再交给系统浏览器
    # （之前只放行 doubao.link，链接 302 到别的域名就会被甩出去）
    invoke-interface {p2}, Landroid/webkit/WebResourceRequest;->getUrl()Landroid/net/Uri;

    move-result-object v0

    if-eqz v0, :ml73_scheme_cont

    invoke-virtual {v0}, Landroid/net/Uri;->getScheme()Ljava/lang/String;

    move-result-object v1

    if-eqz v1, :ml73_scheme_cont

    const-string v2, "http"

    invoke-virtual {v1, v2}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v2

    if-eqz v2, :ml73_scheme_cont

    const/4 v0, 0x0

    return v0

    :ml73_scheme_cont
    # 内嵌浏览模式：全部交给 WebView（否则 302 到别的域名又会弹浏览器）
    sget-boolean v0, Lcom/ml73/saveeditor/MainActivity;->inAppNav:Z

    if-eqz v0, :ml73_nav_check

    const/4 v0, 0x0

    return v0

    :ml73_nav_check
    .line 202
    invoke-interface {p2}, Landroid/webkit/WebResourceRequest;->getUrl()Landroid/net/Uri;

    move-result-object p1

    .line 203
    const/4 p2, 0x0

    if-nez p1, :cond_0

    return p2

    .line 204
    :cond_0
    invoke-virtual {p1}, Landroid/net/Uri;->getScheme()Ljava/lang/String;

    move-result-object v0

    if-nez v0, :cond_1

    const-string v0, ""

    goto :goto_0

    :cond_1
    invoke-virtual {p1}, Landroid/net/Uri;->getScheme()Ljava/lang/String;

    move-result-object v0

    .line 205
    :goto_0
    invoke-virtual {p1}, Landroid/net/Uri;->getHost()Ljava/lang/String;

    move-result-object v1

    if-eqz v1, :cond_2

    const-string v1, "app.ml73.local"

    invoke-virtual {p1}, Landroid/net/Uri;->getHost()Ljava/lang/String;

    move-result-object v2

    invoke-virtual {v1, v2}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v1

    if-eqz v1, :cond_2

    return p2

    .line 206
    :cond_2
    # 白名单：这些站点的页面在 App 内直接加载（不甩给浏览器）
    invoke-virtual {p1}, Landroid/net/Uri;->getHost()Ljava/lang/String;

    move-result-object v2

    if-eqz v2, :ml73_allow_done

    const-string v1, "doubao.link"

    invoke-virtual {v2, v1}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z

    move-result v1

    if-eqz v1, :ml73_allow_done

    const-string v1, "volces.com"

    invoke-virtual {v2, v1}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z

    move-result v1

    if-nez v1, :ml73_allow_done

    # 命中白名单：返回 false → WebView 自己加载
    return p2

    :ml73_allow_done
    const-string v1, "http"

    invoke-virtual {v1, v0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v1

    if-nez v1, :cond_4

    const-string v1, "https"

    invoke-virtual {v1, v0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v0

    if-eqz v0, :cond_3

    goto :goto_1

    .line 212
    :cond_3
    return p2

    .line 208
    :cond_4
    :goto_1
    :try_start_0
    iget-object p2, p0, Lcom/ml73/saveeditor/MainActivity$3;->this$0:Lcom/ml73/saveeditor/MainActivity;

    new-instance v0, Landroid/content/Intent;

    const-string v1, "android.intent.action.VIEW"

    invoke-direct {v0, v1, p1}, Landroid/content/Intent;-><init>(Ljava/lang/String;Landroid/net/Uri;)V

    invoke-virtual {p2, v0}, Lcom/ml73/saveeditor/MainActivity;->startActivity(Landroid/content/Intent;)V
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    goto :goto_2

    .line 209
    :catch_0
    move-exception p1

    :goto_2
    nop

    .line 210
    const/4 p1, 0x1

    return p1
.end method
