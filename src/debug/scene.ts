import * as T from 'three/webgpu'

export function attachInspector(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  renderer: T.WebGPURenderer,
) {
  const find = (id: string) => scene.getObjectByProperty('uuid', id)
  const finite = (values: number[]) =>
    values.length === 3 && values.every((v) => Number.isFinite(v) && Math.abs(v) <= 100)
  let frame = { drawCalls: 0, triangles: 0 }

  return {
    scene: () => {
      const rows: object[] = []
      scene.traverse((o) =>
        rows.push({
          id: o.uuid,
          name: o.name,
          type: o.type,
          parent: o.parent?.uuid,
          position: o.position.toArray(),
          visible: o.visible,
        }),
      )
      return rows
    },
    camera: (position: number[], focus: number[]) => {
      if (!finite(position) || !finite(focus)) return false
      camera.position.fromArray(position)
      camera.lookAt(new T.Vector3().fromArray(focus))
      return true
    },
    transform: (id: string, position: number[]) => {
      const o = find(id)
      if (!o || o === scene || !finite(position) || o.userData.editable !== true) return false
      o.position.fromArray(position)
      return true
    },
    sample: () => {
      frame = {
        drawCalls: renderer.info.render.drawCalls,
        triangles: renderer.info.render.triangles,
      }
    },
    metrics: () => {
      const budget = { drawCalls: 250, triangles: 400000, textures: 96 }
      const current = {
        drawCalls: frame.drawCalls,
        triangles: frame.triangles,
        textures: renderer.info.memory.textures,
      }
      return {
        ...frame,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        width: renderer.domElement.width,
        height: renderer.domElement.height,
        budget,
        withinBudget:
          current.drawCalls <= budget.drawCalls &&
          current.triangles <= budget.triangles &&
          current.textures <= budget.textures,
      }
    },
  }
}
