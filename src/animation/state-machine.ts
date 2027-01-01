import * as T from 'three/webgpu'

export interface TransitionOptions {
  fade?: number
  loop?: boolean
}

/**
 * Small clip state machine on top of AnimationMixer.
 * States are named clips; `go(name)` crossfades from the current state.
 */
export class ClipStateMachine {
  readonly mixer: T.AnimationMixer
  readonly states = new Map<string, T.AnimationAction>()
  current: string | null = null
  transitions = 0

  constructor(
    root: T.Object3D,
    clips: T.AnimationClip[],
    readonly defaultFade = 0.35,
  ) {
    this.mixer = new T.AnimationMixer(root)
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip)
      action.enabled = true
      this.states.set(clip.name, action)
    }
  }

  get names() {
    return [...this.states.keys()]
  }

  go(name: string, options: TransitionOptions = {}) {
    const next = this.states.get(name)
    if (!next) return false
    if (this.current === name) return true
    const fade = options.fade ?? this.defaultFade
    const prev = this.current ? this.states.get(this.current) : undefined
    next.reset()
    next.setLoop(options.loop === false ? T.LoopOnce : T.LoopRepeat, Number.POSITIVE_INFINITY)
    next.clampWhenFinished = options.loop === false
    next.play()
    if (prev) {
      prev.crossFadeTo(next, fade, false)
    } else {
      next.fadeIn(fade)
    }
    this.current = name
    this.transitions++
    return true
  }

  update(dt: number) {
    this.mixer.update(dt)
  }

  weight(name: string) {
    return this.states.get(name)?.getEffectiveWeight() ?? 0
  }

  dispose() {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.mixer.getRoot() as T.Object3D)
  }
}
