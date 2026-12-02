package com.margelo.nitro.sbcontainers

import com.google.android.material.bottomsheet.BottomSheetBehavior

/** The [BottomSheetBehavior] state for this detent. */
internal fun SheetDetent.toBehaviorState(): Int = when (this) {
  SheetDetent.COLLAPSED -> BottomSheetBehavior.STATE_COLLAPSED
  SheetDetent.MEDIUM -> BottomSheetBehavior.STATE_HALF_EXPANDED
  SheetDetent.LARGE -> BottomSheetBehavior.STATE_EXPANDED
}

/** The detent for a settled [BottomSheetBehavior] state. */
internal fun SheetDetent.Companion.fromBehaviorState(state: Int): SheetDetent = when (state) {
  BottomSheetBehavior.STATE_COLLAPSED -> SheetDetent.COLLAPSED
  BottomSheetBehavior.STATE_EXPANDED -> SheetDetent.LARGE
  else -> SheetDetent.MEDIUM
}
