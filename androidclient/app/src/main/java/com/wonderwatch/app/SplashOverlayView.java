package com.wonderwatch.app;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.animation.LinearInterpolator;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Clean dark-mode splash & animated loading screen matching WonderWatch Desktop.
 */
public final class SplashOverlayView extends FrameLayout {

    private static final int BG_DARK = Color.parseColor("#0C0D0C");
    private static final int SURFACE_TRACK = Color.parseColor("#1B1E1B");
    private static final int BRAND_LIME = Color.parseColor("#B4F030");
    private static final int ICON_INNER = Color.parseColor("#0C0D0C");
    private static final int TEXT_PRIMARY = Color.parseColor("#F2F4F0");
    private static final int TEXT_MUTED = Color.parseColor("#9BA097");

    private final EmblemSpinnerView emblemView;
    private final TextView statusLabel;
    private boolean dismissed = false;

    public SplashOverlayView(Context context) {
        super(context);
        setBackgroundColor(BG_DARK);
        setClickable(true);
        setFocusable(true);

        LinearLayout centerStack = new LinearLayout(context);
        centerStack.setOrientation(LinearLayout.VERTICAL);
        centerStack.setGravity(Gravity.CENTER_HORIZONTAL);

        emblemView = new EmblemSpinnerView(context);
        int emblemPx = dp(104);
        LinearLayout.LayoutParams emblemParams = new LinearLayout.LayoutParams(emblemPx, emblemPx);
        emblemParams.bottomMargin = dp(18);
        centerStack.addView(emblemView, emblemParams);

        LinearLayout brandRow = new LinearLayout(context);
        brandRow.setOrientation(LinearLayout.HORIZONTAL);
        brandRow.setGravity(Gravity.CENTER);

        TextView wonderText = new TextView(context);
        wonderText.setText("WONDER");
        wonderText.setTextColor(TEXT_PRIMARY);
        wonderText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        wonderText.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        wonderText.setLetterSpacing(0.06f);

        TextView watchText = new TextView(context);
        watchText.setText("WATCH");
        watchText.setTextColor(BRAND_LIME);
        watchText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        watchText.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        watchText.setLetterSpacing(0.06f);

        brandRow.addView(wonderText);
        brandRow.addView(watchText);

        LinearLayout.LayoutParams brandParams = new LinearLayout.LayoutParams(
            LayoutParams.WRAP_CONTENT,
            LayoutParams.WRAP_CONTENT
        );
        brandParams.bottomMargin = dp(8);
        centerStack.addView(brandRow, brandParams);

        statusLabel = new TextView(context);
        statusLabel.setText("Loading WonderWatch...");
        statusLabel.setTextColor(TEXT_MUTED);
        statusLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        statusLabel.setGravity(Gravity.CENTER);
        centerStack.addView(statusLabel);

        LayoutParams stackParams = new LayoutParams(
            LayoutParams.WRAP_CONTENT,
            LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        );
        addView(centerStack, stackParams);
    }

    public void setStatusText(final String text) {
        if (dismissed) return;
        post(new Runnable() {
            @Override
            public void run() {
                statusLabel.setText(text);
            }
        });
    }

    public void dismissAnimated() {
        if (dismissed) return;
        dismissed = true;
        animate()
            .alpha(0f)
            .setDuration(150)
            .setInterpolator(new android.view.animation.DecelerateInterpolator())
            .setListener(new AnimatorListenerAdapter() {
                @Override
                public void onAnimationEnd(Animator animation) {
                    emblemView.stopAnimations();
                    setVisibility(View.GONE);
                }
            })
            .start();
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        ));
    }

    private static final class EmblemSpinnerView extends View {
        private final Paint ringTrackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint ringArcPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint badgePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint playPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF ringRect = new RectF();
        private final RectF badgeRect = new RectF();
        private final Path playPath = new Path();

        private ValueAnimator spinAnimator;
        private float angle = 0f;

        EmblemSpinnerView(Context context) {
            super(context);
            float stroke = dpF(2.5f);

            ringTrackPaint.setStyle(Paint.Style.STROKE);
            ringTrackPaint.setStrokeWidth(stroke);
            ringTrackPaint.setColor(SURFACE_TRACK);

            ringArcPaint.setStyle(Paint.Style.STROKE);
            ringArcPaint.setStrokeWidth(stroke);
            ringArcPaint.setStrokeCap(Paint.Cap.SQUARE);
            ringArcPaint.setColor(BRAND_LIME);

            badgePaint.setStyle(Paint.Style.FILL);
            badgePaint.setColor(BRAND_LIME);

            playPaint.setStyle(Paint.Style.FILL_AND_STROKE);
            playPaint.setStrokeWidth(dpF(2f));
            playPaint.setStrokeJoin(Paint.Join.ROUND);
            playPaint.setColor(ICON_INNER);

            startAnimations();
        }

        private void startAnimations() {
            spinAnimator = ValueAnimator.ofFloat(0f, 360f);
            spinAnimator.setDuration(1050);
            spinAnimator.setRepeatCount(ValueAnimator.INFINITE);
            spinAnimator.setInterpolator(new LinearInterpolator());
            spinAnimator.addUpdateListener(new ValueAnimator.AnimatorUpdateListener() {
                @Override
                public void onAnimationUpdate(ValueAnimator animation) {
                    angle = (Float) animation.getAnimatedValue();
                    invalidate();
                }
            });
            spinAnimator.start();
        }

        void stopAnimations() {
            if (spinAnimator != null) spinAnimator.cancel();
        }

        @Override
        protected void onSizeChanged(int w, int h, int oldw, int oldh) {
            super.onSizeChanged(w, h, oldw, oldh);
            float pad = dpF(6f);
            ringRect.set(pad, pad, w - pad, h - pad);

            float badgeSize = w * 0.56f;
            float left = (w - badgeSize) / 2f;
            float top = (h - badgeSize) / 2f;
            badgeRect.set(left, top, left + badgeSize, top + badgeSize);

            playPath.reset();
            playPath.moveTo(left + badgeSize * 0.39f, top + badgeSize * 0.30f);
            playPath.lineTo(left + badgeSize * 0.72f, top + badgeSize * 0.50f);
            playPath.lineTo(left + badgeSize * 0.39f, top + badgeSize * 0.70f);
            playPath.close();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float cx = getWidth() / 2f;
            float cy = getHeight() / 2f;

            // Track ring & mechanical orbital arc
            canvas.drawOval(ringRect, ringTrackPaint);
            canvas.save();
            canvas.rotate(angle, cx, cy);
            canvas.drawArc(ringRect, -90f, 110f, false, ringArcPaint);
            canvas.restore();

            // Precision Matte Signal Lime emblem
            float radius = dpF(6f);
            canvas.drawRoundRect(badgeRect, radius, radius, badgePaint);
            canvas.drawPath(playPath, playPaint);
        }

        private float dpF(float v) {
            return TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                v,
                getResources().getDisplayMetrics()
            );
        }
    }
}
