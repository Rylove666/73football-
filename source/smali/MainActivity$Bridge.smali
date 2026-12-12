.class Lcom/ml73/saveeditor/MainActivity$Bridge;
.super Ljava/lang/Object;
.source "MainActivity.java"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/ml73/saveeditor/MainActivity;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x2
    name = "Bridge"
.end annotation


# instance fields
.field final synthetic this$0:Lcom/ml73/saveeditor/MainActivity;


# direct methods
.method private constructor <init>(Lcom/ml73/saveeditor/MainActivity;)V
    .locals 0

    .line 581
    iput-object p1, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method

.method synthetic constructor <init>(Lcom/ml73/saveeditor/MainActivity;Lcom/ml73/saveeditor/MainActivity$1;)V
    .locals 0

    .line 581
    invoke-direct {p0, p1}, Lcom/ml73/saveeditor/MainActivity$Bridge;-><init>(Lcom/ml73/saveeditor/MainActivity;)V

    return-void
.end method


# virtual methods
.method public checkApkUpdateSilent()V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 625
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    const/4 v1, 0x0

    invoke-static {v0, v1}, Lcom/ml73/saveeditor/ApkUpdater;->check(Landroid/app/Activity;Z)V

    return-void
.end method

.method public checkUpdate()V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 610
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    new-instance v1, Lcom/ml73/saveeditor/MainActivity$Bridge$3;

    invoke-direct {v1, p0}, Lcom/ml73/saveeditor/MainActivity$Bridge$3;-><init>(Lcom/ml73/saveeditor/MainActivity$Bridge;)V

    invoke-virtual {v0, v1}, Lcom/ml73/saveeditor/MainActivity;->runOnUiThread(Ljava/lang/Runnable;)V

    return-void
.end method

.method public saveFile(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 585
    const-string v0, ""

    if-nez p2, :cond_0

    move-object p2, v0

    :cond_0
    const/4 v1, 0x0

    :try_start_0
    invoke-static {p2, v1}, Landroid/util/Base64;->decode(Ljava/lang/String;I)[B

    move-result-object p2

    .line 586
    if-eqz p1, :cond_1

    invoke-virtual {p1}, Ljava/lang/String;->length()I

    move-result v1

    if-nez v1, :cond_2

    :cond_1
    const-string p1, "73ml-save.imlsave"

    .line 587
    :cond_2
    if-nez p3, :cond_3

    move-object p3, v0

    .line 588
    :cond_3
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    new-instance v1, Lcom/ml73/saveeditor/MainActivity$Bridge$1;

    invoke-direct {v1, p0, p1, p2, p3}, Lcom/ml73/saveeditor/MainActivity$Bridge$1;-><init>(Lcom/ml73/saveeditor/MainActivity$Bridge;Ljava/lang/String;[BLjava/lang/String;)V

    invoke-virtual {v0, v1}, Lcom/ml73/saveeditor/MainActivity;->runOnUiThread(Ljava/lang/Runnable;)V
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    .line 594
    goto :goto_0

    .line 592
    :catch_0
    move-exception p1

    .line 593
    iget-object p2, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    new-instance p3, Ljava/lang/StringBuilder;

    invoke-direct {p3}, Ljava/lang/StringBuilder;-><init>()V

    const-string v0, "\u4fdd\u5b58\u5931\u8d25\uff1a"

    invoke-virtual {p3, v0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move-result-object p3

    invoke-virtual {p1}, Ljava/lang/Exception;->getMessage()Ljava/lang/String;

    move-result-object p1

    invoke-virtual {p3, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move-result-object p1

    invoke-virtual {p1}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p1

    invoke-static {p2, p1}, Lcom/ml73/saveeditor/MainActivity;->access$700(Lcom/ml73/saveeditor/MainActivity;Ljava/lang/String;)V

    .line 595
    :goto_0
    return-void
.end method

.method public checkApkUpdate()V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 620
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    const/4 v1, 0x1

    invoke-static {v0, v1}, Lcom/ml73/saveeditor/ApkUpdater;->check(Landroid/app/Activity;Z)V

    return-void
.end method

.method public setApkManifest(Ljava/lang/String;)V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 630
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1}, Lcom/ml73/saveeditor/ApkUpdater;->setManifestUrl(Landroid/content/Context;Ljava/lang/String;)V

    return-void
.end method

.method public copyText(Ljava/lang/String;)V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 640
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1}, Lcom/ml73/saveeditor/ApkUpdater;->copyToClipboard(Landroid/content/Context;Ljava/lang/String;)V

    return-void
.end method

.method public setProxy(Ljava/lang/String;Ljava/lang/String;)V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 650
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2}, Lcom/ml73/saveeditor/ApkUpdater;->setProxy(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V

    return-void
.end method

.method public getAppInfo()Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->appInfo(Landroid/content/Context;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public lastCheck()Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    invoke-static {}, Lcom/ml73/saveeditor/ApkUpdater;->lastCheckResult()Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public parseSubscription(Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1}, Lcom/ml73/saveeditor/ApkUpdater;->subscriptionNodes(Landroid/content/Context;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public installDownloaded()V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->installDownloaded(Landroid/app/Activity;)V

    return-void
.end method

.method public downloadedVersion()I
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->downloadedCode(Landroid/content/Context;)I

    move-result v0

    return v0
.end method

.method public clearDownloaded()V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->clearDownloaded(Landroid/content/Context;)V

    return-void
.end method

.method public downloadQuietly()V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->downloadQuiet(Landroid/app/Activity;)V

    return-void
.end method

.method public openExternal(Ljava/lang/String;)V
    .locals 3
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    # 网页链接一律在 App 内打开（旧页面还在调 openExternal，这里兜住，不再交给浏览器）
    if-eqz p1, :ml73_ext_normal

    const-string v0, "http"

    invoke-virtual {p1, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v0

    if-eqz v0, :ml73_ext_normal

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/MainActivity;->access$1000(Lcom/ml73/saveeditor/MainActivity;)Landroid/webkit/WebView;

    move-result-object v1

    if-nez v1, :ml73_ext_normal

    const/4 v0, 0x1

    sput-boolean v0, Lcom/ml73/saveeditor/MainActivity;->inAppNav:Z

    new-instance v0, Lcom/ml73/saveeditor/OpenRunner;

    invoke-direct {v0, v1, p1}, Lcom/ml73/saveeditor/OpenRunner;-><init>(Landroid/webkit/WebView;Ljava/lang/String;)V

    invoke-virtual {v1, v0}, Landroid/webkit/WebView;->post(Ljava/lang/Runnable;)Z

    return-void

    :ml73_ext_normal
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1}, Lcom/ml73/saveeditor/ApkUpdater;->openExternal(Landroid/content/Context;Ljava/lang/String;)V

    return-void
.end method

.method public netGet(Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1}, Lcom/ml73/saveeditor/ApkUpdater;->netGet(Landroid/content/Context;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public getDeviceCode()Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->deviceCode(Landroid/content/Context;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public getVersionCode()I
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->versionCode(Landroid/content/Context;)I

    move-result v0

    return v0
.end method

.method public shareMail(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2, p3}, Lcom/ml73/saveeditor/ApkUpdater;->shareMail(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    return-void
.end method

.method public shareText(Ljava/lang/String;Ljava/lang/String;)V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2}, Lcom/ml73/saveeditor/ApkUpdater;->shareText(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V

    return-void
.end method

.method public logDiag(Ljava/lang/String;Ljava/lang/String;)V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V

    return-void
.end method

.method public readDiag()Ljava/lang/String;
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    const v1, 0x9c40

    invoke-static {v0, v1}, Lcom/ml73/saveeditor/DiagLog;->tail(Landroid/content/Context;I)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public clearDiag()V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/DiagLog;->clear(Landroid/content/Context;)V

    return-void
.end method

.method public diagPath()Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/DiagLog;->file(Landroid/content/Context;)Ljava/io/File;

    move-result-object v0

    invoke-virtual {v0}, Ljava/io/File;->getAbsolutePath()Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public openInApp(Ljava/lang/String;)V
    .locals 4
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    # 第一行就写日志：能判断「方法到底进没进来」
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    const-string v1, "openInApp-entry"

    invoke-static {v0, v1, p1}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V

    # 非 http(s) 协议（mailto: / tel: / intent: …）不能塞进 WebView，交给系统
    if-eqz p1, :ml73_inapp_http

    const-string v1, "http"

    invoke-virtual {p1, v1}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v1

    # v1 != 0 表示是 http(s) → 才用内置窗口；否则交给系统（mailto / tel / intent）
    if-nez v1, :ml73_inapp_http

    invoke-static {v0, p1}, Lcom/ml73/saveeditor/ApkUpdater;->openExternal(Landroid/content/Context;Ljava/lang/String;)V

    const-string v1, "openInApp-external"

    invoke-static {v0, v1, p1}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V

    return-void

    :ml73_inapp_http

    :try_start_0
    new-instance v2, Landroid/content/Intent;

    const-class v3, Lcom/ml73/saveeditor/OnlineActivity;

    invoke-direct {v2, v0, v3}, Landroid/content/Intent;-><init>(Landroid/content/Context;Ljava/lang/Class;)V

    const-string v3, "url"

    invoke-virtual {v2, v3, p1}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;

    invoke-virtual {v0, v2}, Lcom/ml73/saveeditor/MainActivity;->startActivity(Landroid/content/Intent;)V

    const-string v1, "openInApp-ok"

    invoke-static {v0, v1, p1}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0

    return-void

    :catch_0
    move-exception v1

    const-string v2, "openInApp-fail"

    invoke-static {v0, v2, v1}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/Throwable;)V

    return-void
.end method

.method public installPage(Ljava/lang/String;)Z
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1}, Lcom/ml73/saveeditor/ApkUpdater;->installPage(Landroid/content/Context;Ljava/lang/String;)Z

    move-result v0

    return v0
.end method

.method public pageVersion()Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->pageVersion(Landroid/content/Context;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public setPageVersion(Ljava/lang/String;)V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1}, Lcom/ml73/saveeditor/ApkUpdater;->setPageVersion(Landroid/content/Context;Ljava/lang/String;)V

    return-void
.end method

.method public netAsync(Ljava/lang/String;)V
    .locals 3
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/MainActivity;->access$1000(Lcom/ml73/saveeditor/MainActivity;)Landroid/webkit/WebView;

    move-result-object v1

    move-object v2, p1

    invoke-static {v0, v1, v2}, Lcom/ml73/saveeditor/ApkUpdater;->netAsync(Landroid/content/Context;Landroid/webkit/WebView;Ljava/lang/String;)V

    return-void
.end method

.method public netGetHeader(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2, p3}, Lcom/ml73/saveeditor/ApkUpdater;->netGetHeader(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public netPostHeader(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2, p3, p4}, Lcom/ml73/saveeditor/ApkUpdater;->netPostHeader(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public netPut(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2, p3}, Lcom/ml73/saveeditor/ApkUpdater;->netPut(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public netGetAuth(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2}, Lcom/ml73/saveeditor/ApkUpdater;->netGetAuth(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public netPost(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0, p1, p2, p3}, Lcom/ml73/saveeditor/ApkUpdater;->netPost(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method

.method public testUpdateLines()V
    .locals 1
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 660
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    invoke-static {v0}, Lcom/ml73/saveeditor/ApkUpdater;->testLines(Landroid/app/Activity;)V

    return-void
.end method

.method public toastMsg(Ljava/lang/String;)V
    .locals 2
    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    .line 599
    iget-object v0, p0, Lcom/ml73/saveeditor/MainActivity$Bridge;->this$0:Lcom/ml73/saveeditor/MainActivity;

    new-instance v1, Lcom/ml73/saveeditor/MainActivity$Bridge$2;

    invoke-direct {v1, p0, p1}, Lcom/ml73/saveeditor/MainActivity$Bridge$2;-><init>(Lcom/ml73/saveeditor/MainActivity$Bridge;Ljava/lang/String;)V

    invoke-virtual {v0, v1}, Lcom/ml73/saveeditor/MainActivity;->runOnUiThread(Ljava/lang/Runnable;)V

    .line 603
    return-void
.end method
