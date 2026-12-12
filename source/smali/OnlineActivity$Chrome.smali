.class public Lcom/ml73/saveeditor/OnlineActivity$Chrome;
.super Landroid/webkit/WebChromeClient;

.field final synthetic this$0:Lcom/ml73/saveeditor/OnlineActivity;


.method constructor <init>(Lcom/ml73/saveeditor/OnlineActivity;)V
    .locals 0

    iput-object p1, p0, Lcom/ml73/saveeditor/OnlineActivity$Chrome;->this$0:Lcom/ml73/saveeditor/OnlineActivity;

    invoke-direct {p0}, Landroid/webkit/WebChromeClient;-><init>()V

    return-void
.end method


.method public onShowFileChooser(Landroid/webkit/WebView;Landroid/webkit/ValueCallback;Landroid/webkit/WebChromeClient$FileChooserParams;)Z
    .locals 4

    # 网页里的 <input type=file>：弹系统文件选择器，选完把 Uri 交回去
    :try_start_0
    iget-object v0, p0, Lcom/ml73/saveeditor/OnlineActivity$Chrome;->this$0:Lcom/ml73/saveeditor/OnlineActivity;

    iput-object p2, v0, Lcom/ml73/saveeditor/OnlineActivity;->pendingCallback:Landroid/webkit/ValueCallback;

    new-instance v1, Landroid/content/Intent;

    const-string v2, "android.intent.action.GET_CONTENT"

    invoke-direct {v1, v2}, Landroid/content/Intent;-><init>(Ljava/lang/String;)V

    const-string v2, "android.intent.category.OPENABLE"

    invoke-virtual {v1, v2}, Landroid/content/Intent;->addCategory(Ljava/lang/String;)Landroid/content/Intent;

    const-string v2, "*/*"

    invoke-virtual {v1, v2}, Landroid/content/Intent;->setType(Ljava/lang/String;)Landroid/content/Intent;

    const-string v2, "filePick-open"

    const-string v3, "start"

    invoke-static {v0, v2, v3}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V

    const/16 v2, 0x1001

    invoke-virtual {v0, v1, v2}, Landroid/app/Activity;->startActivityForResult(Landroid/content/Intent;I)V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0

    const/4 v0, 0x1

    return v0

    :catch_0
    move-exception v0

    iget-object v1, p0, Lcom/ml73/saveeditor/OnlineActivity$Chrome;->this$0:Lcom/ml73/saveeditor/OnlineActivity;

    const-string v2, "filePick-fail"

    invoke-static {v1, v2, v0}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/Throwable;)V

    const/4 v0, 0x0

    return v0
.end method


.method public onConsoleMessage(Landroid/webkit/ConsoleMessage;)Z
    .locals 3

    :try_start_0
    new-instance v0, Ljava/lang/StringBuilder;

    invoke-direct {v0}, Ljava/lang/StringBuilder;-><init>()V

    invoke-virtual {p1}, Landroid/webkit/ConsoleMessage;->message()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v0, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v1, " @"

    invoke-virtual {v0, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {p1}, Landroid/webkit/ConsoleMessage;->sourceId()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v0, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v1, ":"

    invoke-virtual {v0, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {p1}, Landroid/webkit/ConsoleMessage;->lineNumber()I

    move-result v1

    invoke-virtual {v0, v1}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    invoke-virtual {v0}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v0

    iget-object v1, p0, Lcom/ml73/saveeditor/OnlineActivity$Chrome;->this$0:Lcom/ml73/saveeditor/OnlineActivity;

    const-string v2, "console"

    invoke-static {v1, v2, v0}, Lcom/ml73/saveeditor/DiagLog;->w(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V
    :try_end_0
    .catch Ljava/lang/Throwable; {:try_start_0 .. :try_end_0} :catch_0

    goto :done

    :catch_0
    move-exception v0

    :done
    const/4 v0, 0x0

    return v0
.end method
