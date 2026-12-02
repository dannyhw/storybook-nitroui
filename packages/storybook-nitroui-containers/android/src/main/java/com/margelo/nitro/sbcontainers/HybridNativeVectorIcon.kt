package com.margelo.nitro.sbcontainers

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.view.View
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.min

/** The hybrid view behind `VectorIcon` on Android. */
class HybridNativeVectorIcon
private constructor(
  private val icon: VectorIconView,
  override val nativeState: ViewState,
) : HybridNativeVectorIconSpec(), NativeView, ViewOperations by nativeState {
  override var viewBox: DoubleArray = doubleArrayOf(0.0, 0.0, 24.0, 24.0)
  override var paths: Array<String> = emptyArray()
  override var colors: DoubleArray = DoubleArray(0)
  override var fillRules: DoubleArray = DoubleArray(0)
  override var clips: DoubleArray = DoubleArray(0)

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    icon.update(
      if (viewBox.size == 4) viewBox else doubleArrayOf(0.0, 0.0, 24.0, 24.0),
      paths.mapIndexed { index, path ->
        VectorIconView.Layer(
          path = NormalizedPath.parse(path),
          color = packedToArgb(colors.getOrElse(index) { 255.0 }),
          evenOdd = fillRules.getOrElse(index) { 0.0 } == 1.0,
          clip = clips.getOrElse(index) { -1.0 }.toInt(),
        )
      },
    )
  }

  companion object : HybridNativeVectorIconSpec.Companion {
    override fun constructor(): HybridNativeVectorIcon {
      val icon = VectorIconView(AndroidHost.context)
      return HybridNativeVectorIcon(icon, ViewState(icon))
    }

    /** 0xRRGGBBAA in a JavaScript number to an Android ARGB int. */
    fun packedToArgb(packed: Double): Int {
      val value = packed.toLong() and 0xffffffffL
      val rgb = (value shr 8) and 0xffffffL
      val alpha = value and 0xffL
      return ((alpha shl 24) or rgb).toInt()
    }
  }
}

/** Paths in the form `normalizeSvgPath` produces: absolute `M x y`, `L x y`, `C x1 y1 x2 y2 x y` and `Z`. */
object NormalizedPath {
  fun parse(string: String): Path {
    val path = Path()
    val numbers = ArrayList<Float>(6)
    var command = ' '
    fun flush() {
      when {
        command == 'M' && numbers.size >= 2 -> path.moveTo(numbers[0], numbers[1])
        command == 'L' && numbers.size >= 2 -> path.lineTo(numbers[0], numbers[1])
        command == 'C' && numbers.size >= 6 -> path.cubicTo(numbers[0], numbers[1], numbers[2], numbers[3], numbers[4], numbers[5])
        command == 'Z' -> path.close()
      }
      numbers.clear()
    }
    for (token in string.split(' ')) {
      if (token.isEmpty()) continue
      if (token[0].isLetter()) {
        flush()
        command = token[0]
      } else {
        token.toFloatOrNull()?.let { numbers.add(it) }
      }
    }
    flush()
    return path
  }
}

/** Fills each layer's path, scaled uniformly to fit the view and centred. */
@SuppressLint("ViewConstructor")
class VectorIconView(context: Context) : View(context) {
  data class Layer(val path: Path, val color: Int, val evenOdd: Boolean, val clip: Int)

  private var viewBox = doubleArrayOf(0.0, 0.0, 24.0, 24.0)
  private var layers: List<Layer> = emptyList()
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val matrix = Matrix()
  private val scaled = Path()
  private val clipPath = Path()

  init {
    isClickable = false
    isFocusable = false
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  fun update(viewBox: DoubleArray, layers: List<Layer>) {
    this.viewBox = viewBox
    this.layers = layers
    invalidate()
  }

  // Touches fall through to the view behind the icon.
  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: android.view.MotionEvent?): Boolean = false

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val boxWidth = viewBox[2].toFloat()
    val boxHeight = viewBox[3].toFloat()
    if (boxWidth <= 0f || boxHeight <= 0f || width == 0 || height == 0) return
    val scale = min(width / boxWidth, height / boxHeight)
    matrix.reset()
    matrix.setTranslate(-viewBox[0].toFloat(), -viewBox[1].toFloat())
    matrix.postScale(scale, scale)
    matrix.postTranslate((width - boxWidth * scale) / 2f, (height - boxHeight * scale) / 2f)
    for (layer in layers) {
      layer.path.transform(matrix, scaled)
      scaled.fillType = if (layer.evenOdd) Path.FillType.EVEN_ODD else Path.FillType.WINDING
      paint.color = layer.color
      val clip = layers.getOrNull(layer.clip)
      if (clip != null) {
        clip.path.transform(matrix, clipPath)
        clipPath.fillType = if (clip.evenOdd) Path.FillType.EVEN_ODD else Path.FillType.WINDING
        canvas.save()
        canvas.clipPath(clipPath)
        canvas.drawPath(scaled, paint)
        canvas.restore()
      } else {
        canvas.drawPath(scaled, paint)
      }
    }
  }
}
