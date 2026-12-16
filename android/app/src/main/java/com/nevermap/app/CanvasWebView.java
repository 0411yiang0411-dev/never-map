package com.nevermap.app;

import android.content.Context;
import android.os.Build;
import android.view.MotionEvent;
import android.webkit.WebView;

/** Request early stylus delivery without consuming events or changing the selected tool. */
final class CanvasWebView extends WebView {
    CanvasWebView(Context context) {
        super(context);
        setOverScrollMode(OVER_SCROLL_NEVER);
        setHorizontalScrollBarEnabled(false);
        setVerticalScrollBarEnabled(false);
        if (Build.VERSION.SDK_INT >= 33) setAutoHandwritingEnabled(false);
    }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN || action == MotionEvent.ACTION_POINTER_DOWN) {
            int type = event.getToolType(event.getActionIndex());
            if (type == MotionEvent.TOOL_TYPE_STYLUS || type == MotionEvent.TOOL_TYPE_ERASER)
                requestUnbufferedDispatch(event);
        }
        return super.dispatchTouchEvent(event);
    }
}
