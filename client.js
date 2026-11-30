window.__ModuleLoader__.load({
  id: "@sixzjd/dsh-workbuddy-connect",
  factory: (require) => {
    const React = require("react");
    const h = React.createElement;
    // The plugin page's own primitives, so a contributed action is the same
    // component, size and icon as the page's built-in Update button rather than
    // a lookalike that drifts when the page's design changes.
    const {
      Button,
      IconRefreshOutlineRegular,
    } = require("@deepseek-ai/dsh-client-ui-primitives");
    window.__WB_ERR__ = window.__WB_ERR__ || [];
    const note = (where, error) => {
      try {
        window.__WB_ERR__.push(where + ": " + String((error && error.stack) || error));
      } catch {}
    };

    /** Host routes (literal here and in the host half: the two bundles build independently). */
    const BASE = "/plugins/dsh-workbuddy-connect";
    const STATUS_PATH = `${BASE}/status`;
    const LOGIN_PATH = `${BASE}/login`;
    const MODELS_PATH = `${BASE}/models`;
    const AUTH_PATH = `${BASE}/auth`;
    const UPDATE_PATH = `${BASE}/update`;
    const ACCOUNTS_PATH = `${BASE}/accounts`;
    const CHECKIN_PATH = `${BASE}/checkin`;

    const zh = {
      title: "WorkBuddy",
      subtitle: "接入 WorkBuddy 模型（国际版 / 国内版）。",
      signIn: "登录 WorkBuddy",
      importDesktop: "从桌面 App 导入",
      signInHint: "点击后在新标签页打开 WorkBuddy 授权页，完成登录后回到这里。",
      waiting: "等待授权中…",
      openLogin: "打开授权页面",
      signedIn: "已登录",
      signedOut: "未登录",
      logout: "退出登录",
      nickname: "账号",
      expires: "凭据有效期",
      domain: "域",
      catalog: "模型目录",
      catalogLive: "实时列表",
      catalogSaved: "上次保存的列表",
      catalogFallback: "内置列表",
      catalogUpdated: "更新于",
      catalogError: "最近刷新失败：",
      refresh: "刷新目录",
      refreshing: "刷新中…",
      models: "模型开关",
      search: "搜索模型 / ID",
      enableAll: "全部开启",
      disableAll: "全部关闭",
      freeTag: "免费",
      paidTag: "需积分",
      modelCount: "个模型",
      importJSON: "导入 JSON",
      exportJSON: "导出 JSON",
      transferRisk: "JSON 含明文访问/刷新令牌，可直接访问账号。请勿分享、上传或提交版本库；仅从可信文件导入（最大 4 MB）。",
      exportConfirm: "导出含明文访问/刷新令牌，可直接访问账号。仅保存到安全位置，切勿分享。继续？",
      importDone: (n) => `已导入/更新 ${n} 个账号`,
      fileTooLarge: "JSON 文件不能超过 4 MB",
      accountDisabled: "已停用",
      accountEnabled: "已启用",
      enableAccount: "启用",
      disableAccount: "停用",
      accountsAndCredits: "账号与积分",
      modelsAndContext: "模型与上下文",
      noEnabledAccounts: "暂无已启用账号，请先启用账号。",
      lastKnownCredits: "上次成功读取的余额",
      clearConfirm: "清除这个版本的全部账号？所有登录信息会从本机删除。",
      staleStatus: "状态更新失败，正在显示上次成功读取的数据。",
      allCredits: "所有账号积分",
      noAccounts: "暂无账号，请添加账号或导入 JSON。",
      creditsUpdated: "更新于",
      refreshCredits: "刷新积分",
      rotationHint: "请求在已启用账号中自动轮询；积分不足时尝试其他账号，停用账号不参与新请求或自动签到",
      accounts: "账号管理",
      clearAll: "清除全部",
      checkIn: "每日签到",
      checkInOn: "自动签到",
      checkInHint: "每天自动为已启用账号领取 Buddy 加油站积分",
      checkInTime: "签到时间（UTC+8）",
      checkInNow: "立即签到",
      checkInLogs: "签到日志",
      checkInClear: "清空日志",
      checkInEmpty: "还没有签到记录",
      checkInClaimed: (n) => `已领取 ${n} 积分`,
      checkInAlready: "今天已领取",
      checkInNoCampaign: "当前没有签到活动",
      checkInBefore: "活动窗口尚未开启",
      checkInError: "签到失败",
      removeAccount: "移除",
      accountExpired: "已过期",
      addAccount: "添加账号",
      addAccountHint: "添加新账号，已有账号会被保留",
      accountRemoved: "已移除账号",
      removeConfirm: "退出这个账号？它的登录信息会从本机删除，其他账号不受影响。",
      rateTag: "倍率",
      ctxTag: "上下文",
      imgTag: "图片",
      effortTag: "推理",
      maxWindow: "使用上游声明的最大上下文窗口",
      maxWindowHint: "关闭时按上游的默认窗口发送请求（300K），开启时按最大窗口（1M）",
      credits: "额度",
      creditsNone: "暂无额度信息",
      creditsRemain: "剩余",
      creditsTotal: "总量",
      creditsUnlimited: "不限",
      creditsEnd: "到期",
      creditsError: "额度读取失败：",
      identity: "客户端身份",
      errorLoad: "无法读取连接器状态",
      retry: "重试",
      failed: "操作失败",
      signedOutHint: "登录后才会出现模型分组。",
      sessionStale: "上游拒绝了这份凭据：桌面 App 换过会话了。点「从桌面 App 导入」重新接入，或重新登录。",
      updateTitle: "插件更新",
      updateHint: "git 版本可以在这里一键检查并更新到上游最新提交；DSH 自己只给官方插件显示「更新」。",
      accountRestricted: "上游已限制这个账号（不是凭据问题，重新登录或重新导入都无效）。只有申诉才能解除：在 WorkBuddy 里提交反馈。",
      tabGlobal: "国际版",
      tabCN: "国内版",
    };
    const en = {
      title: "WorkBuddy",
      subtitle: "WorkBuddy models (Global / CN) in DSH.",
      signIn: "Sign in to WorkBuddy",
      importDesktop: "Import from the desktop app",
      signInHint: "Opens the WorkBuddy authorization page in a new tab; come back here when it is done.",
      waiting: "waiting for authorization…",
      openLogin: "Open the authorization page",
      signedIn: "Signed in",
      signedOut: "Signed out",
      logout: "Sign out",
      nickname: "Account",
      expires: "Credential expires",
      domain: "Domain",
      catalog: "Model catalog",
      catalogLive: "live list",
      catalogSaved: "saved list",
      catalogFallback: "built-in list",
      catalogUpdated: "updated",
      catalogError: "last refresh failed: ",
      refresh: "Refresh catalog",
      refreshing: "Refreshing…",
      models: "Model toggles",
      search: "search models / id",
      enableAll: "Enable all",
      disableAll: "Disable all",
      freeTag: "free",
      paidTag: "uses credits",
      modelCount: "models",
      importJSON: "Import JSON",
      exportJSON: "Export JSON",
      transferRisk: "JSON contains plaintext access/refresh tokens granting account access. Do not share, upload or commit it. Import trusted files only (max 4 MB).",
      exportConfirm: "This export contains plaintext access/refresh tokens granting account access. Save it securely and never share it. Continue?",
      importDone: (n) => `Imported/updated ${n} accounts`,
      fileTooLarge: "JSON must not exceed 4 MB",
      accountDisabled: "disabled",
      accountEnabled: "enabled",
      enableAccount: "Enable",
      disableAccount: "Disable",
      accountsAndCredits: "Accounts & credits",
      modelsAndContext: "Models & context",
      noEnabledAccounts: "No enabled accounts. Enable an account first.",
      lastKnownCredits: "Last successfully read balance",
      clearConfirm: "Clear all accounts for this edition? Their sign-ins will be deleted from this machine.",
      staleStatus: "Status update failed. Showing the last successfully read data.",
      allCredits: "All account credits",
      noAccounts: "No accounts yet. Add an account or import JSON.",
      creditsUpdated: "Updated",
      refreshCredits: "Refresh credits",
      rotationHint: "Requests rotate through enabled accounts and retry other accounts when credits run out. Disabled accounts are excluded from new requests and auto check-in.",
      accounts: "Accounts",
      clearAll: "Clear all",
      checkIn: "Daily check-in",
      checkInOn: "Auto check-in",
      checkInHint: "Claim the Buddy 加油站 credits for enabled accounts each day",
      checkInTime: "Check-in time (UTC+8)",
      checkInNow: "Check in now",
      checkInLogs: "Check-in log",
      checkInClear: "Clear log",
      checkInEmpty: "No check-ins recorded yet",
      checkInClaimed: (n) => `Claimed ${n} credits`,
      checkInAlready: "Already claimed today",
      checkInNoCampaign: "No active campaign",
      checkInBefore: "Window not open yet",
      checkInError: "Check-in failed",
      removeAccount: "Remove",
      accountExpired: "expired",
      addAccount: "Add account",
      addAccountHint: "Add another account; existing accounts are kept.",
      accountRemoved: "Account removed",
      removeConfirm: "Sign out of this account? Its sign-in will be deleted from this machine; other accounts are kept.",
      rateTag: "rate",
      ctxTag: "ctx",
      imgTag: "image",
      effortTag: "reasoning",
      maxWindow: "Use the upstream's maximum context window",
      maxWindowHint: "Off sends the upstream's default window (300K); on sends the largest one (1M)",
      credits: "Quota",
      creditsNone: "No quota information yet",
      creditsRemain: "remaining",
      creditsTotal: "total",
      creditsUnlimited: "unlimited",
      creditsEnd: "expires",
      creditsError: "Could not read the quota: ",
      identity: "client identity",
      errorLoad: "Cannot read connector status",
      retry: "Retry",
      failed: "Action failed",
      signedOutHint: "The model group appears after you sign in.",
      sessionStale: "The upstream refused this credential — the desktop app rotated its session. Press “Import from the desktop app” again, or sign in once more.",
      updateTitle: "Plugin update",
      updateHint: "For a git install this checks upstream and updates to its latest commit in one click; DSH itself only shows Update for official plugins.",
      accountRestricted: "The upstream has restricted this account — this is not a credential problem, so signing in or importing again will not help. Only an appeal lifts it: submit feedback in WorkBuddy.",
      tabGlobal: "Global",
      tabCN: "China",
    };
    const L = typeof navigator !== "undefined" && /^zh/i.test(navigator.language || "") ? zh : en;

    const css = `
      .wb-card{border:.5px solid var(--dsw-alias-border-l2,#dedee3);border-radius:var(--dsw-radius-panel,12px);background:var(--dsw-alias-bg-layer-1,#fff);overflow:hidden}
      .wb-head{display:flex;align-items:center;gap:10px;width:100%;padding:14px 16px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
      .wb-head:hover{background:var(--dsw-alias-interactive-bg-hover,#f1f1f3)}
      .wb-title{font-size:14px;font-weight:600}
      .wb-sub{color:var(--dsw-alias-label-secondary,#74747c);font-size:12px;margin-top:2px}
      .wb-chev{margin-left:auto;color:var(--dsw-alias-label-tertiary,#9a9aa3);transition:transform .15s}
      .wb-chev.wb-open{transform:rotate(90deg)}
      .wb-tabs{display:flex;gap:4px;padding:3px;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-2,#f1f1f3);width:fit-content}
      .wb-tab{display:flex;align-items:center;gap:6px;height:28px;padding:0 12px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#74747c);font:inherit;font-size:13px;cursor:pointer}
      .wb-tab:hover{color:var(--dsw-alias-label-primary,#25252a)}
      .wb-tab[aria-selected="true"]{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#25252a);box-shadow:0 .5px 2px rgba(0,0,0,.08)}
      .wb-dot{width:7px;height:7px;border-radius:99px;background:var(--dsw-alias-label-tertiary,#9a9aa3);flex:none}
      .wb-dot.wb-dot-on{background:var(--dsw-alias-state-success-primary,#2f9e44)}
      .wb-dot.wb-dot-load{background:var(--dsw-alias-state-warning-primary,#d98416)}
      .wb-body{padding:2px 16px 16px;display:flex;flex-direction:column;gap:14px}
      .wb-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .wb-section{border:.5px solid var(--dsw-alias-border-l2,#dedee3);border-radius:var(--dsw-radius-md,8px);min-width:0}
      .wb-section>summary{padding:12px;font-size:13px;font-weight:600;cursor:pointer;overflow-wrap:anywhere}
      .wb-section>summary:hover{background:var(--dsw-alias-interactive-bg-hover,#f1f1f3)}
      .wb-section>summary:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:-2px}
      .wb-section-body{padding:0 12px 12px;min-width:0}
      .wb-section-body>.wb-row:first-child{padding-top:2px}
      .wb-row-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-left:auto}
      .wb-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#74747c)}
      .wb-badge{font-size:11px;padding:2px 8px;border-radius:99px;border:.5px solid var(--dsw-alias-border-l2,#dedee3);color:var(--dsw-alias-label-secondary,#74747c);white-space:nowrap}
      .wb-badge.wb-good{color:var(--dsw-alias-state-business-primary,#4176e6);border-color:currentColor}
      .wb-badge.wb-free{color:var(--dsw-alias-state-success-primary,#2f9e44);border-color:currentColor}
      /* An upstream-declared label (limit-time free, night discount) is
         information, so it stays quiet rather than warning-coloured. */
      .wb-badge.wb-upstream{color:var(--dsw-alias-state-business-primary,#4176e6);border-color:currentColor}
      .wb-input,.wb-button{height:30px;padding:0 10px;color:var(--dsw-alias-label-primary,#25252a);background:var(--dsw-alias-bg-layer-1,#fff);border:.5px solid var(--dsw-alias-border-l4,#d4d6db);border-radius:var(--dsw-radius-md,8px);font:inherit;font-size:13px}
      .wb-input{flex:1;min-width:160px}
      .wb-update-action{display:inline-flex;align-items:center;gap:8px;min-width:0}
      .wb-update-note{color:var(--dsw-alias-label-tertiary,#9a9aa3);font-size:12.5px;line-height:18px;white-space:nowrap}
      .wb-update-note-info{color:var(--dsw-alias-state-business-primary,#4176e6)}
      @media (max-width:720px){.wb-update-note{display:none}}
      .wb-button{cursor:pointer;white-space:nowrap}
      .wb-button:hover{background:var(--dsw-alias-interactive-bg-hover,#f1f1f3)}
      .wb-button:disabled{opacity:.5;cursor:default}
      .wb-button.wb-primary{background:var(--dsw-alias-state-business-primary,#4176e6);border-color:transparent;color:#fff}
      .wb-button.wb-primary:hover{filter:brightness(1.05)}
      .wb-note{font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9aa3);line-height:1.5}
      .wb-error{font-size:12px;color:var(--dsw-alias-state-error-primary,#bd4747)}
      .wb-models{display:flex;flex-direction:column;gap:2px;max-height:280px;overflow:auto;border:.5px solid var(--dsw-alias-border-l2,#dedee3);border-radius:var(--dsw-radius-md,8px);padding:6px}
      .wb-model{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:6px;font-size:13px;flex-wrap:nowrap;min-width:0}
      .wb-model:hover{background:var(--dsw-alias-interactive-bg-hover,#f1f1f3)}
      .wb-model input{accent-color:var(--dsw-alias-state-business-primary,#4176e6);flex:none}
      .wb-model-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .wb-model-id{flex:0 1 auto;min-width:0;max-width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#9a9aa3);font-size:11px}
      .wb-model .wb-badge{flex:none}
      /* Settings-row shape, matching the DSH settings page (and the usage
         dashboard plugin): title + description on the left, one control right. */
      .wb-account-block{margin-top:2px}
      .wb-checkin{margin-top:6px;border-top:.5px solid var(--dsw-alias-border-l2,#dedee3);padding-top:4px}
      .wb-checkin-log{display:flex;align-items:center;gap:8px;padding:3px 0}
      .wb-checkin-logs{max-height:160px;overflow-y:auto}
      .wb-account-label{display:flex;align-items:center;gap:6px}
      .wb-config-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,#dedee3)}
      .wb-config-label{display:flex;flex-direction:column;gap:2px;min-width:0}
      .wb-config-title{font-size:13px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary,#25252a)}
      .wb-config-desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#74747c)}
      .wb-config-control{display:flex;align-items:center;gap:8px;flex:none}
      .wb-config-value{font-size:13px;color:var(--dsw-alias-label-primary,#25252a);max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      /* Same dropdown as the DSH usage dashboard: a settings-style trigger and a
         themed panel, rather than the OS-native menu a <select> produces. */
      .wb-dd{position:relative;min-width:0;max-width:100%}
      .wb-dd-trigger{box-sizing:border-box;display:flex;align-items:center;gap:8px;height:32px;padding:0 12px;border:none;border-radius:var(--dsw-radius-md,8px);background-color:var(--dsw-alias-bg-module-platform,#f5f6f7);color:var(--dsw-alias-label-primary,#25252a);font:inherit;font-size:13px;line-height:20px;cursor:pointer;max-width:100%;transition:background-color .15s ease}
      .wb-dd-trigger:hover{background-color:var(--dsw-alias-interactive-bg-hover,#f1f1f3)}
      .wb-dd-trigger:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:1px}
      .wb-dd-trigger[disabled]{color:var(--dsw-alias-label-tertiary,#9a9aa3);cursor:default}
      .wb-dd-value{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .wb-dd-caret{margin-left:auto;flex:none;color:var(--dsw-alias-label-secondary,#74747c);transition:transform .15s ease}
      .wb-dd-open .wb-dd-caret{transform:rotate(180deg)}
      .wb-dd-panel{position:absolute;z-index:40;top:calc(100% + 6px);left:0;min-width:100%;max-height:320px;overflow-y:auto;padding:6px;border-radius:var(--dsw-radius-panel,12px);background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 8px 24px rgba(0,0,0,.14);border:.5px solid var(--dsw-alias-border-l2,#dedee3)}
      .wb-dd-option{display:flex;align-items:center;gap:12px;padding:9px 12px;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-primary,#25252a);font-size:13px;line-height:20px;cursor:pointer;white-space:nowrap}
      .wb-dd-option-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
      .wb-dd-active{background:var(--dsw-alias-interactive-bg-hover,#f1f1f3)}
      .wb-dd-selected{font-weight:500}
      .wb-dd-check{margin-left:auto;flex:none;color:var(--dsw-alias-label-primary,#25252a)}
      /* Danger actions share the ordinary button's shape (border, radius,
         background) and only change the colour, so the card reads as one set
         of controls rather than a mix of buttons and bare links. */
      .wb-button.wb-danger{color:var(--dsw-alias-state-danger-primary,#d94a4a);border-color:currentColor}
      .wb-button.wb-danger:hover{background:var(--dsw-alias-interactive-bg-hover,#f1f1f3)}
      .wb-quota{display:flex;flex-direction:column;gap:6px}
      .wb-quota-row{display:flex;align-items:center;gap:8px;font-size:12px}
      .wb-account-balances{display:flex;flex-direction:column;gap:8px;margin-top:8px}
      .wb-balance-card{border:.5px solid var(--dsw-alias-border-l2,#dedee3);border-radius:var(--dsw-radius-md,8px);padding:10px 12px;min-width:0;overflow-wrap:anywhere}
      .wb-balance-card .wb-account-name{font-size:13px;font-weight:500;min-width:0;overflow-wrap:anywhere}
      .wb-balance-value{font-size:22px;font-weight:600;margin:8px 0;display:flex;align-items:baseline;gap:5px;font-variant-numeric:tabular-nums}
      .wb-balance-label{font-size:12px;font-weight:400;color:var(--dsw-alias-label-secondary)}
      .wb-balance-ready{color:var(--dsw-alias-state-business-primary)}
      .wb-balance-low{color:var(--dsw-alias-state-warning-primary)}
      .wb-balance-empty,.wb-balance-error{color:var(--dsw-alias-state-error-primary)}
      .wb-balance-muted{color:var(--dsw-alias-label-tertiary)}
      .wb-balance-meter{height:4px;background:var(--dsw-alias-bg-layer-2);border-radius:999px;overflow:hidden;margin:6px 0}
      .wb-balance-meter>span{display:block;height:100%;background:currentColor}
      .wb-balance-value .wb-note{font-weight:400}
      .wb-switch-label{display:inline-flex;align-items:center;gap:8px;font-size:12px;cursor:pointer}
      .wb-switch{appearance:none;box-sizing:border-box;position:relative;width:34px;height:20px;margin:0;border:1px solid var(--dsw-alias-border-l4);border-radius:999px;background:var(--dsw-alias-bg-layer-2);cursor:pointer;flex:none}
      .wb-switch::before{content:"";position:absolute;width:14px;height:14px;left:2px;top:2px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:transform .15s}
      .wb-switch:checked{background:var(--dsw-alias-state-business-primary);border-color:var(--dsw-alias-state-business-primary)}
      .wb-switch:checked::before{transform:translateX(14px);background:var(--dsw-alias-bg-layer-1)}
      .wb-switch:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:3px}
      .wb-switch:disabled{opacity:.5;cursor:default}
      @media(prefers-reduced-motion:reduce){.wb-switch::before{transition:none}}
      .wb-dd-option[aria-disabled="true"]{opacity:.5;cursor:not-allowed}
      .wb-bar{flex:1;height:6px;border-radius:99px;background:var(--dsw-alias-border-l2,#dedee3);overflow:hidden}
      .wb-bar span{display:block;height:100%;background:var(--dsw-alias-state-business-primary,#4176e6)}
      .wb-check{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary,#74747c);cursor:pointer}
      .wb-check input{accent-color:var(--dsw-alias-state-business-primary,#4176e6)}
      .wb-link{color:var(--dsw-alias-state-business-primary,#4176e6);text-decoration:none;cursor:pointer}
      @media(max-width:480px){.wb-config-row{flex-wrap:wrap;gap:8px}.wb-row-actions{max-width:100%;margin-left:0}.wb-input{min-width:100px}.wb-checkin-log{flex-wrap:wrap}.wb-balance-card .wb-row-actions{width:100%}.wb-model{flex-wrap:wrap}.wb-model-id{max-width:100%}}
      @media(prefers-reduced-motion:reduce){.wb-chev{transition:none}}
    `;

    // Low means at most 10% of a known package total.
    const creditTone = (account) => {
      if (account.enabled === false) return "muted"
      if (account.creditsError) return "error"
      const total = account.credits?.total
      if (!Number.isFinite(total)) return "muted"
      if (total <= 0) return "empty"
      const size = account.credits?.totalSize
      return Number.isFinite(size) && size > 0 && total / size <= 0.1 ? "low" : "ready"
    }

    const timeText = (ms) => {
      if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return ""
      const d = new Date(ms)
      return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
    }

    /** 200,000 tokens reads as 200K, 1,048,576 as 1M — never 195K or 1024K. */
    const ctxText = (n) => {
      if (!Number.isFinite(n) || n <= 0) return ""
      if (n >= 1e6) return `${Math.round(n / 1e5) / 10}M`
      return `${Math.round(n / 1e3)}K`
    }

    /**
     * Time choices for the check-in dropdown. Every half hour from 10:00 to
     * 23:30, plus 00:00–09:30 for people who prefer a late-night claim; the
     * upstream window opens at 10:00 UTC+8 so earlier slots simply re-attempt
     * the previous window, which is harmless (the endpoint is idempotent).
     */
    const checkInTimeOptions = () => {
      const out = []
      for (let minute = 0; minute < 1440; minute += 30) {
        out.push({
          value: String(minute),
          label: `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`,
        })
      }
      return out
    }
    /** One log row's short result label. */
    const checkInStatusText = (log) => {
      if (log.status === "claimed") return L.checkInClaimed(log.amount ?? 100)
      if (log.status === "already-claimed") return L.checkInAlready
      if (log.status === "no-campaign") return L.checkInNoCampaign
      if (log.status === "before-window") return L.checkInBefore
      return `${L.checkInError}: ${log.message ?? ""}`.slice(0, 60)
    }

    const isStatus = (value) => typeof value === "object" && value !== null && !Array.isArray(value) && value.status === "ok"

    /**
     * A dropdown shaped exactly like the DSH settings' own select and the usage
     * dashboard's picker: a trigger on the module-platform background, a panel
     * with a check on the selected row. The native <select> rendered the OS menu
     * shown in the screenshot, which does not belong to this theme; keeping the
     * same markup and --dsw-* tokens makes the account switcher read as part of
     * the settings page rather than an embedded widget.
     */
    function Dropdown({ label, value, options, onChange, disabled }) {
      const [open, setOpen] = React.useState(false)
      const [active, setActive] = React.useState(-1)
      const rootRef = React.useRef(null)
      const triggerRef = React.useRef(null)
      const listRef = React.useRef(null)
      const listId = React.useMemo(() => "wb-dd-" + Math.random().toString(36).slice(2, 9), [])
      const current = options.find((option) => option.value === value)
      const choose = (index) => {
        const option = options[index]
        if (option?.disabled) return
        if (option !== undefined) onChange(option.value)
        setOpen(false)
        setActive(-1)
        triggerRef.current?.focus?.()
      }
      const onKeyDown = (event) => {
        if (event.key === "Escape") { setOpen(false); return }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault()
          if (!open) { setOpen(true); setActive(Math.max(0, options.findIndex((o) => o.value === value))); return }
          const delta = event.key === "ArrowDown" ? 1 : -1
          setActive((i) => (i + delta + options.length) % options.length)
          return
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          if (open) choose(active);
          else setOpen(true)
        }
      }
      React.useEffect(() => {
        if (!open) return
        const onPointerDown = (event) => {
          if (!rootRef.current?.contains?.(event.target)) setOpen(false)
        }
        document.addEventListener("pointerdown", onPointerDown)
        return () => document.removeEventListener("pointerdown", onPointerDown)
      }, [open])
      React.useEffect(() => {
        if (!open || active < 0 || listRef.current === null) return
        listRef.current.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: "nearest" })
      }, [open, active])

      return h("div", { className: "wb-dd", ref: rootRef },
        h("button", {
          type: "button",
          className: `wb-dd-trigger${open ? " wb-dd-open" : ""}`,
          ref: triggerRef,
          disabled: disabled === true,
          "aria-label": label,
          "aria-haspopup": "listbox",
          "aria-expanded": open,
          onClick: () => setOpen((v) => !v),
          onKeyDown,
        },
          h("span", { className: "wb-dd-value" }, current?.label ?? ""),
          h("svg", { className: "wb-dd-caret", width: 12, height: 12, viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true", focusable: "false" },
            h("path", { d: "M3 4.5L6 7.5L9 4.5", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" }))),
        open ? h("div", { className: "wb-dd-panel", role: "listbox", ref: listRef, "aria-label": label, "aria-activedescendant": active >= 0 ? `${listId}-${active}` : undefined },
          options.map((option, index) => h("div", {
            key: option.value,
            "data-index": index,
            id: `${listId}-${index}`,
            role: "option",
            "aria-selected": option.value === value,
            "aria-disabled": option.disabled === true,
            className: `wb-dd-option${option.value === value ? " wb-dd-selected" : ""}${index === active ? " wb-dd-active" : ""}`,
            onPointerEnter: () => setActive(index),
            onClick: () => choose(index),
          },
            h("span", { className: "wb-dd-option-label" }, option.label),
            option.value === value
              ? h("svg", { className: "wb-dd-check", width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
                  h("path", { d: "M3.5 8.5L6.5 11.5L12.5 4.5", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }))
              : null))) : null);
    }

    /** One row of the model list: the toggle, the name, the id, and its badges. */
    function modelRow(m, rowOptions) {
      const { busy, setModelEnabled } = rowOptions
      return h("label", { key: m.id, className: "wb-model" },
        h("input", {
          type: "checkbox",
          checked: m.enabled !== false,
          disabled: busy,
          onChange: (e) => {
            // The toggle names ONE model and its new state; it never sends a
            // list derived from a snapshot of the page. A snapshot is stale
            // the moment the catalog refreshes, and a complement computed from
            // a stale one can disable every model but the one clicked.
            void setModelEnabled(m.id, e.target.checked)
          },
        }),
        h("span", { className: "wb-model-name", title: m.name }, m.name),
        h("span", { className: "wb-model-id", title: m.id }, m.id),
        m.free ? h("span", { className: "wb-badge wb-free" }, L.freeTag) : null,
        // The upstream's own labels (限时免费 / 夜间折扣 / any future 订阅优先)
        // are rendered verbatim. That is the whole point: the plugin shows what
        // the upstream declares rather than guessing at a tier — the same rule
        // the reasoning levels follow.
        ...(Array.isArray(m.badges) ? m.badges.map((b) => h("span", { key: "b-" + b, className: "wb-badge wb-upstream" }, b)) : []),
        m.rate ? h("span", { className: "wb-badge" }, `${L.rateTag} ${m.rate}`) : null,
        m.rateUnknown ? h("span", { className: "wb-badge" }, "—") : null,
        m.contextWindow ? h("span", { className: "wb-badge" }, `${L.ctxTag} ${ctxText(m.contextWindow)}`) : null)
    }

    /**
     * One variant's section: sign-in, catalog, model toggles, quota.
     *
     * The status document carries both variants and belongs to the card
     * shell, so switching tabs never refetches and never loses the other
     * variant's data.
     */
    function VariantSection(props) {
      const { provider, status, load, loading } = props
      const [busy, setBusy] = React.useState(false)
      const [accountBusy, setAccountBusy] = React.useState({})
      const [notice, setNotice] = React.useState(null)
      const [query, setQuery] = React.useState("")
      const [login, setLogin] = React.useState(null)
      const fileInput = React.useRef(null)
      const mounted = React.useRef(true)
      React.useEffect(() => {
        mounted.current = true
        return () => { mounted.current = false }
      }, [])

      const variant = status?.variants?.[provider]

      const post = React.useCallback(async (path, body, key, hash) => {
        if (hash) setAccountBusy((current) => ({ ...current, [hash]: body.action === "set-enabled" && !body.enabled ? "disable" : body.action }))
        else setBusy(true)
        setNotice(null)
        try {
          const res = await fetch(path, {
            method: "POST",
            headers: { "content-type": "application/json", "x-dsh-workbuddy-connect-key": key ?? "" },
            body: JSON.stringify(body),
          })
          const doc = res.status === 204 ? null : await res.json().catch(() => null)
          if (!res.ok || doc?.ok === false || doc?.status === "error") throw new Error(doc?.error ?? `${L.failed} (${res.status})`)
          await load({ silent: !!hash })
          return true
        } catch (error) {
          setNotice(error.message ?? L.failed)
          return false
        } finally {
          if (hash) setAccountBusy((current) => ({ ...current, [hash]: false }))
          else setBusy(false)
        }
      }, [load])

      /** Begin the device-authorization flow and start polling for its outcome. */
      const beginLogin = React.useCallback(async () => {
        setBusy(true)
        setNotice(null)
        try {
          const res = await fetch(LOGIN_PATH, {
            method: "POST",
            headers: { "content-type": "application/json", "x-dsh-workbuddy-connect-key": status?.loginKey ?? "" },
            body: JSON.stringify({ action: "begin", provider }),
          })
          if (!res.ok) throw new Error(String(res.status))
          const doc = await res.json()
          if (!mounted.current) return
          if (doc?.status === "pending" && doc.authUrl) {
            setLogin({ url: doc.authUrl, state: doc.state })
            // Open the authorization page straight away. The link below stays
            // in the card as a fallback: a browser may block window.open from
            // an async callback, and the human should still be able to finish.
            try {
              window.open(doc.authUrl, "_blank", "noopener,noreferrer")
            } catch {
              // A blocked popup is not a failed login — the link remains.
            }
          }
          else setNotice(doc?.error ?? L.failed)
        } catch {
          if (mounted.current) setNotice(L.failed)
        } finally {
          if (mounted.current) setBusy(false)
        }
      }, [provider, status])

      /** Adopt the session the WorkBuddy desktop app is already signed in to. */
      const importDesktop = React.useCallback(async () => {
        setBusy(true)
        setNotice(null)
        try {
          const res = await fetch(AUTH_PATH, {
            method: "POST",
            headers: { "content-type": "application/json", "x-dsh-workbuddy-connect-key": status?.authKey ?? "" },
            body: JSON.stringify({ action: "import-desktop", provider }),
          })
          if (!res.ok) throw new Error(String(res.status))
          const doc = await res.json()
          if (!mounted.current) return
          if (doc?.ok === true) await load()
          else setNotice(doc?.error ?? L.failed)
        } catch {
          if (mounted.current) setNotice(L.failed)
        } finally {
          if (mounted.current) setBusy(false)
        }
      }, [provider, status, load])

      /** Poll the pending attempt until the human finishes in the browser. */
      React.useEffect(() => {
        if (!login) return undefined
        let cancelled = false
        const timer = setInterval(async () => {
          try {
            const res = await fetch(LOGIN_PATH, {
              method: "POST",
              headers: { "content-type": "application/json", "x-dsh-workbuddy-connect-key": status?.loginKey ?? "" },
              body: JSON.stringify({ action: "poll", provider, state: login.state }),
            })
            if (!res.ok) throw new Error(String(res.status))
            const doc = await res.json()
            if (cancelled || !mounted.current) return
            if (doc?.status === "complete") {
              setLogin(null)
              await load()
            } else if (doc?.status === "error") {
              setLogin(null)
              setNotice(doc.error ?? L.failed)
            }
          } catch {
            // A transient poll failure is not a failed login: keep polling.
          }
        }, 2500)
        return () => { cancelled = true; clearInterval(timer) }
      }, [login, provider, status, load])

      const importJSON = async (event) => {
        const file = event.target.files?.[0]
        event.target.value = ""
        if (!file) return
        if (file.size > 4 * 1024 * 1024) { setNotice(L.fileTooLarge); return }
        setBusy(true); setNotice(null)
        try {
          let document
          try { document = JSON.parse(await file.text()) } catch { throw new Error(L.failed + ": invalid JSON") }
          const res = await fetch(ACCOUNTS_PATH, {
            method: "POST", cache: "no-store",
            headers: { "content-type": "application/json", "x-dsh-workbuddy-connect-key": status?.accountsKey ?? "" },
            body: JSON.stringify({ action: "import-json", provider, document }),
          })
          const doc = await res.json().catch(() => null)
          if (!res.ok || doc?.ok !== true) throw new Error(doc?.error ?? L.failed)
          await load()
          if (mounted.current) setNotice(L.importDone(doc.imported))
        } catch (error) { if (mounted.current) setNotice(error.message ?? L.failed) }
        finally { if (mounted.current) setBusy(false) }
      }
      const exportJSON = async () => {
        if (!window.confirm(L.exportConfirm)) return
        setBusy(true); setNotice(null)
        try {
          const res = await fetch(ACCOUNTS_PATH, {
            method: "POST", cache: "no-store",
            headers: { "content-type": "application/json", "x-dsh-workbuddy-connect-key": status?.accountsKey ?? "" },
            body: JSON.stringify({ action: "export-json", provider }),
          })
          const doc = await res.json().catch(() => null)
          if (!res.ok || doc?.ok !== true) throw new Error(doc?.error ?? L.failed)
          const url = URL.createObjectURL(new Blob([JSON.stringify(doc.document, null, 2) + "\n"], { type: "application/json" }))
          const link = document.createElement("a")
          try {
            link.href = url; link.download = `${doc.document.channel}-accounts.json`; link.click()
          } finally { URL.revokeObjectURL(url) }
        } catch (error) { if (mounted.current) setNotice(error.message ?? L.failed) }
        finally { if (mounted.current) setBusy(false) }
      }

      const auth = variant?.auth
      const catalog = variant?.catalog
      const models = Array.isArray(catalog?.models) ? catalog.models : []
      const shown = query.trim() === "" ? models : models.filter((m) => `${m.name} ${m.id}`.toLowerCase().includes(query.trim().toLowerCase()))
      // Both mutations name what they change, never a list derived from the
      // page: the server owns the catalog and computes the rest.
      const setModelEnabled = (model, enabled) => post(MODELS_PATH, { action: "set-model", provider, model, enabled }, status?.modelsKey)
      const setAllEnabled = (enabled) => post(MODELS_PATH, { action: "set-all", provider, enabled }, status?.modelsKey)
      // Guarded: an older host does not send this field at all, and the card must
      // keep working against one. Declared before the handlers below, which read it.
      const accounts = Array.isArray(variant?.accounts) ? variant.accounts : []
      const hasEnabledAccounts = accounts.some((account) => account.enabled !== false)
      const setAccountEnabled = (hash, enabled) => post(ACCOUNTS_PATH, { action: "set-enabled", provider, hash, enabled }, status?.accountsKey, hash)
      const checkIn = variant?.checkIn
      const setCheckIn = (patch) => post(CHECKIN_PATH, { action: "set", provider, ...patch }, status?.checkInKey)
      /** Sign out exactly the chosen account; other accounts are kept. */
      const removeAccount = (hash) => {
        if (!window.confirm(L.removeConfirm)) return Promise.resolve(false)
        return post(ACCOUNTS_PATH, { action: "logout-account", provider, hash }, status?.accountsKey, hash)
      }
      /** Clear every account of this edition (never the other realm). */
      const clearAccounts = () => {
        if (!window.confirm(L.clearConfirm)) return Promise.resolve(false)
        return post(ACCOUNTS_PATH, { action: "clear", provider }, status?.accountsKey)
      }

      return h(React.Fragment, null,
        h("details", { className: "wb-section", open: true },
          h("summary", null, L.accountsAndCredits),
          h("div", { className: "wb-section-body" },
          variant?.desktopAvailable === true ? h("div", { className: "wb-row" },
             h("div", { className: "wb-row-actions" }, h("button", { type: "button", className: "wb-button", disabled: busy, onClick: () => void importDesktop() }, L.importDesktop))) : null,
           // All saved accounts are visible; enabled accounts form the request pool.
          h("div", { className: "wb-account-block" },
            h("div", { className: "wb-row" },
              h("span", { className: "wb-label" }, L.accounts),
              h("div", { className: "wb-row-actions" },
                h("button", { type: "button", className: "wb-button", disabled: busy, onClick: () => void beginLogin() }, L.addAccount),
                h("input", { type: "file", accept: ".json,application/json", ref: fileInput, hidden: true, onChange: (event) => void importJSON(event) }),
                h("button", { type: "button", className: "wb-button", disabled: busy, onClick: () => fileInput.current?.click() }, L.importJSON),
                h("button", { type: "button", className: "wb-button", disabled: busy || accounts.length === 0, onClick: () => void exportJSON() }, L.exportJSON),
                h("button", { type: "button", className: "wb-button", disabled: busy || accounts.length === 0, onClick: () => void clearAccounts() }, L.clearAll))),
            h("div", { className: "wb-note", style: { marginTop: 4 } }, L.addAccountHint),
            h("div", { className: "wb-row", style: { marginTop: 12 } },
              h("span", { className: "wb-label" }, L.allCredits),
              h("div", { className: "wb-row-actions" }, h("button", { type: "button", className: "wb-button", disabled: busy || !hasEnabledAccounts, onClick: () => void post(ACCOUNTS_PATH, { action: "refresh-credits", provider }, status?.accountsKey) }, busy ? L.refreshing : L.refreshCredits))),
            h("div", { className: "wb-account-balances" },
              accounts.length === 0 ? h("div", { className: "wb-note", style: { padding: 10 } }, L.noAccounts) :
              accounts.map((account) => h("div", { key: account.hash, className: "wb-balance-card" },
                h("div", { className: "wb-row" },
                  h("span", { className: "wb-account-name" }, account.nickname || account.uidShort),
                  account.expired ? h("span", { className: "wb-badge" }, L.accountExpired) : null,
                  h("div", { className: "wb-row-actions" },
                    h("button", { type: "button", className: "wb-button", disabled: busy || !!accountBusy[account.hash] || account.enabled === false, "aria-label": `${L.refreshCredits} ${account.nickname || account.uidShort}`, onClick: () => void post(ACCOUNTS_PATH, { action: "refresh-credits", provider, hash: account.hash }, status?.accountsKey, account.hash) }, accountBusy[account.hash] === "refresh-credits" || accountBusy[account.hash] === "set-enabled" ? L.refreshing : L.refreshCredits),
                    h("label", { className: "wb-switch-label" },
                      h("input", { type: "checkbox", role: "switch", className: "wb-switch", checked: account.enabled !== false, "aria-checked": account.enabled !== false, disabled: busy || !!accountBusy[account.hash], title: `${L.enableAccount} ${account.nickname || account.uidShort}`, "aria-label": `${L.enableAccount} ${account.nickname || account.uidShort}`, onChange: (event) => void setAccountEnabled(account.hash, event.target.checked) })),
                    h("button", { type: "button", className: "wb-button wb-danger", disabled: busy || !!accountBusy[account.hash], "aria-label": `${L.logout} ${account.nickname || account.uidShort}`, onClick: () => void removeAccount(account.hash) }, L.logout))),
                h("div", { className: `wb-balance-value wb-balance-${creditTone(account)}` },
                  h("span", { className: "wb-balance-label" }, `${L.creditsRemain} `),
                  account.credits && Number.isFinite(account.credits.total) ? account.credits.total : "—",
                  account.credits && Number.isFinite(account.credits.totalSize) ? h("span", { className: "wb-note" }, ` / ${account.credits.totalSize}`) : null),
                account.credits && Number.isFinite(account.credits.totalSize) && account.credits.totalSize > 0 ? h("div", { className: `wb-balance-meter wb-balance-${creditTone(account)}`, "aria-hidden": "true" }, h("span", { style: { width: Math.max(0, Math.min(100, account.credits.total / account.credits.totalSize * 100)) + "%" } })) : null,
                account.creditsError ? h("div", { className: "wb-error" }, `${L.creditsError}${account.creditsError}`,
                  account.credits ? h("div", { className: "wb-note" }, L.lastKnownCredits) : null) : null,
                !account.credits && !account.creditsError ? h("div", { className: "wb-note" }, account.enabled === false ? L.accountDisabled : L.creditsNone) : null,
                account.creditsUpdatedAtMs ? h("div", { className: "wb-note" }, `${L.creditsUpdated}: ${timeText(account.creditsUpdatedAtMs)}`) : null))),
            h("div", { className: "wb-note", style: { marginTop: 6 } }, L.rotationHint),
            h("div", { className: "wb-note", style: { marginTop: 4 } }, L.transferRisk)),
          auth?.accountRestricted ? h("div", { className: "wb-error", style: { marginTop: 4 } },
            L.accountRestricted,
            h("div", { className: "wb-note", style: { marginTop: 2 } }, String(auth.accountRestricted))) : null,
          auth?.sessionStale === true && !auth?.accountRestricted ? h("div", { className: "wb-error", style: { marginTop: 4 } }, L.sessionStale) : null,
          accounts.length === 0 ? h("div", { className: "wb-note", style: { marginTop: 4 } }, L.signedOutHint) : !hasEnabledAccounts ? h("div", { className: "wb-note", style: { marginTop: 4 } }, L.noEnabledAccounts) : null,
          auth?.reason ? h("div", { className: "wb-error", style: { marginTop: 4 } }, auth.reason) : null,
          login ? h("div", { className: "wb-row", style: { marginTop: 8 } },
            h("span", { className: "wb-note" }, L.waiting),
            h("a", { className: "wb-link", href: login.url, target: "_blank", rel: "noreferrer" }, L.openLogin)) : null)),
        // Settings stay reachable even when every saved account is disabled.
        accounts.length > 0 ? h("details", { className: "wb-section" },
          h("summary", null, L.checkIn),
          h("div", { className: "wb-section-body" },
            h("div", { className: "wb-config-row" },
              h("div", { className: "wb-config-label" },
                h("div", { className: "wb-config-title" }, L.checkIn),
                h("div", { className: "wb-config-desc" }, L.checkInHint)),
              h("div", { className: "wb-config-control" },
                h("label", { className: "wb-check" },
                  h("input", {
                    type: "checkbox",
                    checked: checkIn?.enabled === true,
                    disabled: busy,
                    onChange: (e) => void setCheckIn({ enabled: e.target.checked }),
                  }),
                  h("span", null, L.checkInOn)))),
            h("div", { className: "wb-row", style: { marginTop: 4 } },
              h("label", { className: "wb-label" }, L.checkInTime),
              h(Dropdown, {
                label: L.checkInTime,
                value: String(checkIn?.minuteOfDay ?? 605),
                disabled: busy,
                options: checkInTimeOptions(),
                onChange: (value) => void setCheckIn({ minuteOfDay: Number(value) }),
              }),
              h("div", { className: "wb-row-actions" },
                h("button", {
                  type: "button",
                  className: "wb-button",
                  disabled: busy || !hasEnabledAccounts,
                  onClick: () => void post(CHECKIN_PATH, { action: "now", provider }, status?.checkInKey),
                }, L.checkInNow))),
            Array.isArray(checkIn?.record?.logs) && checkIn.record.logs.length > 0
              ? h(React.Fragment, null,
                  // The title row stays OUTSIDE the scroll container: its
                  // scrollbar steals ~12px and pushed this button left of the
                  // two above it. Only the log lines need to scroll.
                  h("div", { className: "wb-row", style: { marginTop: 6 } },
                    h("span", { className: "wb-label" }, L.checkInLogs),
                    h("div", { className: "wb-row-actions" },
                      h("button", {
                        type: "button",
                        className: "wb-button wb-danger",
                        disabled: busy,
                        onClick: () => void post(CHECKIN_PATH, { action: "clear-logs", provider }, status?.checkInKey),
                      }, L.checkInClear))),
                  h("div", { className: "wb-checkin-logs" },
                    checkIn.record.logs.slice(0, 5).map((log) => h("div", { key: log.id, className: "wb-checkin-log" },
                      h("span", { className: "wb-note" }, new Date(log.timestamp).toLocaleString("zh-CN", { hour12: false })),
                      h("span", { className: `wb-badge${log.status === "claimed" ? " wb-free" : ""}` }, checkInStatusText(log)),
                      h("span", { className: "wb-account-name" }, log.account?.nickname ?? log.account?.uidShort ?? "")))))
              : h("div", { className: "wb-note", style: { marginTop: 8 } }, L.checkInEmpty),
            !hasEnabledAccounts ? h("div", { className: "wb-note", style: { marginTop: 8 } }, L.noEnabledAccounts) : null)) : null,
        accounts.length > 0 ? h("details", { className: "wb-section" },
          h("summary", null, L.modelsAndContext),
          h("div", { className: "wb-section-body" },
          h("div", { className: "wb-row" },
            h("span", { className: "wb-label" }, L.catalog),
            h("div", { className: "wb-row-actions" },
              // The source/timestamp badge is deliberately gone: it duplicated
              // information and took the whole row hostage. Only the action stays.
              h("button", { type: "button", className: "wb-button", disabled: busy || loading || !hasEnabledAccounts, onClick: () => void post(MODELS_PATH, { action: "refresh", provider }, status.modelsKey) }, loading ? L.refreshing : L.refresh))),
          catalog?.error ? h("div", { className: "wb-error", style: { marginTop: 4 } }, L.catalogError + catalog.error) : null,
          h("div", { className: "wb-row", style: { marginTop: 6 } },
            h("label", { className: "wb-check" },
              h("input", {
                type: "checkbox",
                checked: variant?.useMaximumContextWindow === true,
                disabled: busy,
                onChange: (e) => void post(MODELS_PATH, { action: "set-max-window", provider, enabled: e.target.checked }, status.modelsKey),
              }),
              h("span", null, L.maxWindow)),
            h("span", { className: "wb-note" }, L.maxWindowHint)),
          h("div", { className: "wb-row", style: { marginTop: 10 } },
            h("span", { className: "wb-label" }, L.models),
            h("input", { className: "wb-input", style: { maxWidth: 180, marginLeft: "auto" }, placeholder: L.search, value: query, onChange: (e) => setQuery(e.target.value) })),
          // A bare count: the paid count and the cache-hit readout were removed
          // — neither helped somebody picking a model.
          h("div", { className: "wb-note", style: { margin: "0 0 6px" } },
            `${shown.length} ${L.modelCount} · ${L.freeTag} ${shown.filter((m) => m.free).length}`),
          h("div", { className: "wb-models" },
            shown.length === 0
              ? h("div", { className: "wb-note" }, "—")
              : shown.map((m) => modelRow(m, { busy, setModelEnabled }))),
          h("div", { className: "wb-row", style: { marginTop: 6 } },
            h("button", { type: "button", className: "wb-button", disabled: busy, onClick: () => void setAllEnabled(true) }, L.enableAll),
            h("button", { type: "button", className: "wb-button", disabled: busy, onClick: () => void setAllEnabled(false) }, L.disableAll)),
          !hasEnabledAccounts ? h("div", { className: "wb-note", style: { marginTop: 8 } }, L.noEnabledAccounts) : null)) : null,
        notice ? h("div", { className: "wb-error", role: "status", "aria-live": "polite" }, notice) : null)
    }

    /**
     * The one card for both WorkBuddy editions.
     *
     * One panel with a variant tab, the way the Qoder connector does it: the
     * two editions share a card, a header and a status poll, and only the
     * section under the active tab differs.
     */
    function WorkBuddyCard() {
      const [open, setOpen] = React.useState(false)
      const [active, setActive] = React.useState("workbuddy-global")
      const [status, setStatus] = React.useState(null)
      const [loadError, setLoadError] = React.useState(null)
      const [loading, setLoading] = React.useState(false)
      const mounted = React.useRef(true)
      React.useEffect(() => {
        mounted.current = true
        return () => { mounted.current = false }
      }, [])

      const load = React.useCallback(async (options = {}) => {
        if (!options.silent) setLoading(true)
        try {
          const res = await fetch(STATUS_PATH, { headers: { accept: "application/json" } })
          if (!res.ok) throw new Error(String(res.status))
          const doc = await res.json()
          if (!mounted.current) return
          if (isStatus(doc)) { setStatus(doc); setLoadError(null) }
          else setLoadError(L.errorLoad)
        } catch {
          if (mounted.current) setLoadError(L.errorLoad)
        } finally {
          if (mounted.current && !options.silent) setLoading(false)
        }
      }, [])

      // The status is cheap (it reads the cached catalog and the stored
      // credential — never the upstream), and the collapsed header shows the
      // sign-in state, so it is loaded whether the card is open or not.
      React.useEffect(() => {
        void load()
        const timer = setInterval(() => void load(), 60_000)
        return () => clearInterval(timer)
      }, [load])

      const variant = status?.variants?.[active]
      /** A tab's dot: green when that edition is signed in, amber while loading. */
      const dotClass = v => (v?.auth?.state === "signed-in" ? "wb-dot wb-dot-on" : status === null ? "wb-dot wb-dot-load" : "wb-dot")

      return h("div", { className: "wb-card" },
        h("style", null, css),
        h("button", { type: "button", className: "wb-head", onClick: () => setOpen((v) => !v), "aria-expanded": open },
          h("span", null,
            h("span", { className: "wb-title" }, L.title),
            h("div", { className: "wb-sub" }, L.subtitle)),
          variant?.auth?.state === "signed-in"
            ? h("span", { className: "wb-badge wb-good" }, variant.displayName)
            : status
              ? h("span", { className: "wb-badge" }, L.signedOut)
              : null,
          h("span", { className: `wb-chev${open ? " wb-open" : ""}`, "aria-hidden": "true" }, "›")),
        open ? h("div", { className: "wb-body" },
          h("div", { className: "wb-tabs", role: "tablist", "aria-label": L.title },
            h("button", { type: "button", role: "tab", className: "wb-tab", "aria-selected": active === "workbuddy-global", onClick: () => setActive("workbuddy-global") },
              h("span", { className: dotClass(status?.variants?.["workbuddy-global"]), "aria-hidden": "true" }),
              h("span", null, L.tabGlobal)),
            h("button", { type: "button", role: "tab", className: "wb-tab", "aria-selected": active === "workbuddy", onClick: () => setActive("workbuddy") },
              h("span", { className: dotClass(status?.variants?.["workbuddy"]), "aria-hidden": "true" }),
              h("span", null, L.tabCN))),
          loadError ? h("div", { className: "wb-error" }, status ? L.staleStatus : loadError, " ", h("button", { type: "button", className: "wb-button", disabled: loading, onClick: () => void load() }, L.retry)) : null,
          status ? h(VariantSection, { key: active, provider: active, status, load, loading }) : h("div", { className: "wb-note" }, loading ? "…" : "—")) : null)
    }

    /**
     * Join the shared 《插件设置》 block with the same rendezvous protocol the
     * sibling connect plugins use: wait for the host's `settings.section`,
     * attach to the existing container when one is registered, otherwise
     * register it (falling back to attaching when a sibling wins the race).
     */
    const SHARED_SECTION_SLOT = "settings.section"
    const SHARED_SECTION_ID = "plugin-settings"
    const SHARED_SECTION_ORDER = 900
    const SHARED_ITEM_SLOT = "plugin-settings.item"
    const SHARED_ITEM_ID = "dsh-workbuddy-connect"
    const SHARED_SECTION_LABEL = "插件设置"

    function PluginSettingsSection(props) {
      return h("ul", {
        style: { display: "flex", flexDirection: "column", gap: 6, padding: 0, listStyle: "none" },
      }, props.renderSlot(SHARED_ITEM_SLOT, {}))
    }

    /** The package name this card belongs to, as the plugin page reports it. */
    const PACKAGE_NAME = "@sixzjd/dsh-workbuddy-connect";
    /** Names an existing profile may still declare from before the rename. */
    const LEGACY_PACKAGE_NAMES = ["dsh-workbuddy-connect"];

    const inject = ["slots"]

    function apply(ctx) {
      try {
        ctx.slots.inject(SHARED_SECTION_SLOT, () => {
          try {
            /**
             * Register the shared block unless a sibling already owns it.
             *
             * The registrant OWNS the child declaration `plugin-settings.item`,
             * and a slot's entries and its declaration die together: disposing
             * the owner collapses the child slot and cascades every sibling's
             * card away with it. That is why disabling whichever connector
             * happened to register the block first used to remove the whole
             * 《插件设置》 entry, taking the still-enabled connectors' cards with
             * it.
             */
            const registerContainer = () => {
              if (ctx.slots.entries(SHARED_SECTION_SLOT).some((entry) => entry.options?.id === SHARED_SECTION_ID)) return undefined
              try {
                return ctx.slots.register({
                  name: SHARED_SECTION_SLOT,
                  id: SHARED_SECTION_ID,
                  order: SHARED_SECTION_ORDER,
                  label: () => SHARED_SECTION_LABEL,
                  children: { [SHARED_ITEM_SLOT]: { kind: "list", scope: "root" } },
                }, PluginSettingsSection)
              } catch (error) {
                // A sibling won the race between the check and the register.
                console.error("[dsh-workbuddy-connect] shared plugin-settings block lost the race; attaching to the winner:", error)
                note("container", error)
                return undefined
              }
            }
            // Depends on the ITEM slot, not the container: the item slot's
            // declaration epoch is what changes when an owner collapses, so
            // this re-fires and re-registers the card after a recovery.
            const disposeItem = ctx.slots.inject(SHARED_ITEM_SLOT, () => ctx.slots.register({
              name: SHARED_ITEM_SLOT,
              id: SHARED_ITEM_ID,
              order: 50,
            }, () => h(WorkBuddyCard)))
            let disposeContainer = registerContainer()
            // Recovery: `settings.section` stays declared by the host, so this
            // subscription outlives a sibling's collapse. Re-adopt the block so
            // the survivors' cards come back without a page reload.
            const unsubscribe = ctx.slots.subscribe(SHARED_SECTION_SLOT, () => {
              disposeContainer = registerContainer() ?? disposeContainer
            })
            return () => {
              unsubscribe()
              disposeItem()
              disposeContainer?.()
            }
          } catch (error) {
            console.error("[dsh-workbuddy-connect] could not register the settings item:", error)
            note("section-inject", error)
          }
        })
      } catch (error) {
        console.error("[dsh-workbuddy-connect] could not register the settings card:", error)
        note("apply", error)
      }
    }

    return { inject, apply }
  },
})
