package com.margelo.nitro.sbcontrols

import android.content.Context
import kotlin.math.roundToInt

/** Converts density-independent pixels to pixels. */
internal fun Context.dp(value: Float): Int = (value * resources.displayMetrics.density).roundToInt()
