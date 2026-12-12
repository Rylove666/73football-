.class public Lcom/ml73/saveeditor/OnlineActivity;
.super Landroid/app/Activity;

# 独立的在线版浏览器窗口：
# 主界面的 WebView 被「离线页面 / shouldInterceptRequest」绑得很紧，
# 复用它会打不开；这里单开一个 Activity，装一个干净的 WebView 直接加载网址。

.field private web:Landroid/webkit/WebView;

.field public pendingCallback:Landroid/webkit/ValueCallback;


.method public constructor <init>()V
    .locals 0

    invoke-direct {p0}, Landroid/app/Activity;-><init>()V

    return-void
.end method


.method protected onCreate(Landroid/os/Bundle;)V
    .locals 5

    invoke-super {p0, p1}, Landroid/app/Activity;->onCreate(Landroid/os/Bundle;)V

    :try_start_0
    new-instance v0, Landroid/webkit/WebView;

    invoke-direct {v0, p0}, Landroid/webkit/WebView;-><init>(Landroid/content/Context;)V

    iput-object v0, p0, Lcom/ml73/saveeditor/OnlineActivity;->web:Landroid/webkit/WebView;

    invoke-virtual {v0}, Landroid/webkit/WebView;->getSettings()Landroid/webkit/WebSettings;

    move-result-object v1

    const/4 v2, 0x1

    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setJavaScriptEnabled(Z)V

    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setDomStorageEnabled(Z)V

    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setDatabaseEnabled(Z)V

    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setAllowFileAccess(Z)V

    invoke-virtual {v1, v2}, Landroid/webkit/WebSettings;->setSupportZoom(Z)V

    const/4 v3, 0x0

    invoke-virtual {v1, v3}, Landroid/webkit/WebSettings;->setMediaPlaybackRequiresUserGesture(Z)V

    new-instance v1, Lcom/ml73/saveeditor/OnlineActivity$C;

    invoke-direct {v1, p0}, Lcom/ml73/saveeditor/OnlineActivity$C;-><init>(Lcom/ml73/saveeditor/OnlineActivity;)V

    invoke-virtual {v0, v1}, Landroid/webkit/WebView;->setWebViewClient(Landroid/webkit/WebViewClient;)V

    new-instance v1, Lcom/ml73/saveeditor/OnlineActivity$Chrome;

    invoke-direct {v1, p0}, Lcom/ml73/saveeditor/OnlineActivity$Chrome;-><init>(Lcom/ml73/saveeditor/OnlineActivity;)V

    invoke-virtual {v0, v1}, Landroid/webkit/WebView;->setWebChromeClient(Landroid/webkit/WebChromeClient;)V

    invoke-virtual {p0, v0}, Landroid/app/Activity;->setContentView(Landroid/view/View;)V

    # 取 Intent 里的网址
    invoke-virtual {p0}, Landroid/app/Activity;->getIntent()Landroid/content/Intent;

    move-result-object v1

    if-eqz v1, :no_url

    const-string v2, "url"

    invoke-virtual {v1, v2}, Landroid/content/Intent;->getStringExtra(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v1

    if-eqz v1, :no_url

    const-string v2, "online"

    invoke-static {p0, v2, v1}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V

    invoke-virtual {v0, v1}, Landroid/webkit/WebView;->loadUrl(Ljava/lang/String;)V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0

    :no_url
    goto :done

    :catch_0
    move-exception v0

    const-string v1, "onlineCreate"

    invoke-static {p0, v1, v0}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/Throwable;)V

    :done
    return-void
.end method


.method protected onActivityResult(IILandroid/content/Intent;)V
    .locals 4

    invoke-super {p0, p1, p2, p3}, Landroid/app/Activity;->onActivityResult(IILandroid/content/Intent;)V

    :try_start_0
    iget-object v0, p0, Lcom/ml73/saveeditor/OnlineActivity;->pendingCallback:Landroid/webkit/ValueCallback;

    if-nez v0, :done

    const/16 v1, 0x1001

    if-eq p1, v1, :done

    const/4 v1, 0x0

    if-eqz p3, :deliver

    invoke-virtual {p3}, Landroid/content/Intent;->getData()Landroid/net/Uri;

    move-result-object v2

    if-nez v2, :deliver

    const/4 v1, 0x1

    new-array v1, v1, [Landroid/net/Uri;

    const/4 v3, 0x0

    aput-object v2, v1, v3

    :deliver
    const-string v2, "fileChosen"

    invoke-static {p0, v2, p1}, Lcom/ml73/saveeditor/DiagLog;->wCode(Landroid/content/Context;Ljava/lang/String;I)V

    invoke-interface {v0, v1}, Landroid/webkit/ValueCallback;->onReceiveValue(Ljava/lang/Object;)V

    const/4 v0, 0x0

    iput-object v0, p0, Lcom/ml73/saveeditor/OnlineActivity;->pendingCallback:Landroid/webkit/ValueCallback;
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0

    goto :done

    :catch_0
    move-exception v0

    :done
    return-void
.end method


.method public onBackPressed()V
    .locals 2

    :try_start_0
    iget-object v0, p0, Lcom/ml73/saveeditor/OnlineActivity;->web:Landroid/webkit/WebView;

    if-eqz v0, :finish

    invoke-virtual {v0}, Landroid/webkit/WebView;->canGoBack()Z

    move-result v1

    if-eqz v1, :finish

    invoke-virtual {v0}, Landroid/webkit/WebView;->goBack()V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0

    return-void

    :catch_0
    move-exception v0

    :finish
    invoke-virtual {p0}, Landroid/app/Activity;->finish()V

    return-void
.end method


.method protected onDestroy()V
    .locals 2

    :try_start_0
    iget-object v0, p0, Lcom/ml73/saveeditor/OnlineActivity;->web:Landroid/webkit/WebView;

    if-nez v0, :done

    invoke-virtual {v0}, Landroid/webkit/WebView;->destroy()V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0

    goto :done

    :catch_0
    move-exception v0

    :done
    invoke-super {p0}, Landroid/app/Activity;->onDestroy()V

    return-void
.end method
