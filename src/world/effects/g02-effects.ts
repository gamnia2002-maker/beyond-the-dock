import * as T from 'three'
import type { DockMotion } from '../motion/motion-controller'
import { enclose, type Library } from '../materials/procedural-materials'
export const leak = [-0.68, 2.79, -8.935] as const
/** Where the shaft lands, relative to the point directly below the opening. */
const drift = [0.22, -0.24] as const

/**
 * Additive volume shaft on an open cone. Grazing edges fade by Fresnel, density decays from the
 * source (v = 1) to the far end (v = 0), and slow bands suggest haze moving through the light.
 */
export function shaft(color: number, strength: number) {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color(color) },
      uStrength: { value: strength },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vShaft;
      varying vec3 vShaftNormal;
      varying vec3 vShaftView;
      void main() {
        vShaft = uv;
        vec4 eye = modelViewMatrix * vec4( position, 1.0 );
        vShaftNormal = normalMatrix * normal;
        vShaftView = -eye.xyz;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uTime;
      varying vec2 vShaft;
      varying vec3 vShaftNormal;
      varying vec3 vShaftView;
      void main() {
        float facing = abs( dot( normalize( vShaftNormal ), normalize( vShaftView ) ) );
        float soft = pow( facing, 1.7 );
        float fall = mix( 0.3, 1.0, vShaft.y * vShaft.y ) * smoothstep( 0.0, 0.1, vShaft.y );
        float haze = 0.84 + 0.1 * sin( vShaft.y * 21.0 + uTime * 0.5 + vShaft.x * 12.566 )
          + 0.06 * sin( vShaft.y * 47.0 - uTime * 0.8 );
        gl_FragColor = vec4( uColor, clamp( soft * fall * haze * uStrength, 0.0, 1.0 ) );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  })
}

/**
 * Standing water. The mirror term intersects the reflected ray with the container interior
 * analytically: side walls, ceiling, the bright opening and the two carton faces beside the gap.
 * It needs no second scene pass, so it survives unchanged at every quality level.
 */
function pool(lib: Library) {
  const u = {
    uTime: { value: 0 },
    uRipple: { value: 1 },
    uLoad: { value: new T.Vector2(1, 1) },
    uHole: { value: new T.Vector2(leak[0], leak[2]) },
  }
  const mat = new T.MeshStandardMaterial({
    color: 0x0c1518,
    roughness: 0.05,
    metalness: 0,
    normalMap: lib.maps.ripple,
    normalScale: new T.Vector2(0.09, 0.09),
    alphaMap: lib.maps.pool,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  mat.onBeforeCompile = (shader) => {
    enclose(shader)
    Object.assign(shader.uniforms, u)
    shader.fragmentShader =
      `uniform float uTime;
      uniform float uRipple;
      uniform vec2 uLoad;
      uniform vec2 uHole;
      ` +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          vec2 poolAway = vDockPosition.xz - uHole;
          float poolRange = max( length( poolAway ), 0.01 );
          float poolFront = uRipple * 0.62;
          float poolWave = sin( ( poolRange - poolFront ) * 78.0 ) * exp( -abs( poolRange - poolFront ) * 15.0 ) * ( 1.0 - uRipple );
          poolWave = poolWave * 0.16 + 0.006 * sin( poolRange * 34.0 - uTime * 5.0 );
          vec2 poolTilt = poolAway / poolRange * poolWave;
          normal = normalize( normal + ( viewMatrix * vec4( poolTilt.x, 0.0, poolTilt.y, 0.0 ) ).xyz );`,
        )
        .replace(
          '#include <opaque_fragment>',
          `vec3 poolNormal = inverseTransformDirection( normal, viewMatrix );
          vec3 poolView = normalize( vDockPosition - cameraPosition );
          vec3 poolRay = reflect( poolView, poolNormal );
          poolRay.y = max( poolRay.y, 0.02 );
          poolRay.x = abs( poolRay.x ) < 0.0001 ? 0.0001 : poolRay.x;
          poolRay.z = abs( poolRay.z ) < 0.0001 ? 0.0001 : poolRay.z;
          poolRay = normalize( poolRay );
          float poolWall = ( ( poolRay.x > 0.0 ? 1.17 : -1.17 ) - vDockPosition.x ) / poolRay.x;
          float poolRoof = ( 2.73 - vDockPosition.y ) / poolRay.y;
          float poolReach = min( poolWall, poolRoof );
          vec3 poolHit = vDockPosition + poolRay * poolReach;
          vec3 poolMirror = vec3( 0.05, 0.056, 0.055 ) * ( 0.5 + 0.7 * exp( -poolHit.y * 0.9 ) );
          if ( poolRoof < poolWall ) {
            float poolGap = length( poolHit.xz - uHole );
            poolMirror += vec3( 1.0, 0.94, 0.8 ) * ( 9.0 * ( 1.0 - smoothstep( 0.035, 0.075, poolGap ) ) + 0.4 * exp( -poolGap * 6.0 ) );
          }
          float poolSide = ( ( poolRay.z > 0.0 ? -8.72 : -9.15 ) - vDockPosition.z ) / poolRay.z;
          float poolFull = poolRay.z > 0.0 ? uLoad.x : uLoad.y;
          if ( poolFull > 0.5 && poolSide > 0.0 && poolSide < poolReach ) {
            vec3 poolBox = vDockPosition + poolRay * poolSide;
            if ( poolBox.y < 1.2 && poolBox.x < 0.0 )
              poolMirror = vec3( 0.13, 0.082, 0.045 ) * ( 0.35 + 1.1 * exp( -poolBox.y * 1.5 ) );
          }
          float poolFresnel = 0.075 + 0.925 * pow( 1.0 - clamp( dot( -poolView, poolNormal ), 0.0, 1.0 ), 5.0 );
          vec3 poolShine = poolMirror * poolFresnel;
          outgoingLight += poolShine;
          float poolGlint = max3( reflectedLight.directSpecular + reflectedLight.indirectSpecular + poolShine );
          diffuseColor.a = clamp( diffuseColor.a + poolGlint * smoothstep( 0.05, 0.4, diffuseColor.a ), 0.0, 1.0 );
          #include <opaque_fragment>`,
        )
  }
  return { mat, u }
}

/** Dust caught in the shaft. Each mote drifts on its own slow orbit inside the cone. */
function motes(length: number) {
  const n = 180,
    pos = new Float32Array(n * 3),
    seed = new Float32Array(n)
  let k = 4177
  const r = () => (k = (k * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < n; i++) {
    const v = r(),
      a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * (0.045 + 0.15 * (1 - v)) * 1.15
    pos.set([Math.cos(a) * d, (v - 0.5) * length, Math.sin(a) * d], i * 3)
    seed[i] = r()
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('aSeed', new T.BufferAttribute(seed, 1))
  const mat = new T.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      varying float vMote;
      void main() {
        float t = uTime * ( 0.1 + aSeed * 0.16 ) + aSeed * 40.0;
        vec3 p = position + vec3( sin( t ), sin( t * 0.7 + 2.0 ) * 1.6, cos( t * 0.9 ) ) * 0.022;
        vec4 eye = modelViewMatrix * vec4( p, 1.0 );
        vMote = 0.35 + 0.65 * abs( sin( t * 2.3 ) );
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp( ( 4.0 + aSeed * 7.0 ) / max( -eye.z, 0.3 ), 1.0, 9.0 );
      }`,
    fragmentShader: `
      varying float vMote;
      void main() {
        float d = length( gl_PointCoord - 0.5 );
        gl_FragColor = vec4( 1.0, 0.92, 0.76, ( 1.0 - smoothstep( 0.1, 0.5, d ) ) * vMote * 0.55 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  return { points: new T.Points(g, mat), mat, n }
}

export function effects(scene: T.Scene, lib: Library) {
  const g = new T.Group()
  g.position.set(leak[0], 0, leak[2])
  scene.add(g)
  const quiet = <O extends T.Object3D>(o: O, order: number) => {
    o.raycast = () => {}
    o.renderOrder = order
    g.add(o)
    return o
  }
  // Volumetric shaft leaning from the opening toward the damaged rear loads.
  const from = new T.Vector3(0, 2.75, 0),
    to = new T.Vector3(drift[0], 0, drift[1]),
    axis = from.clone().sub(to),
    length = axis.length(),
    lean = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize()),
    centre = from.clone().add(to).multiplyScalar(0.5)
  const beams = [
    [0.05, 0.21, 0.2],
    [0.024, 0.1, 0.24],
  ].map(([top, bottom, power]) => {
    const beam = quiet(new T.Mesh(new T.CylinderGeometry(top, bottom, length, 40, 1, true), shaft(0xffedc2, power)), 5)
    beam.position.copy(centre)
    beam.quaternion.copy(lean)
    return beam
  })
  const dust = motes(length)
  quiet(dust.points, 6)
  dust.points.position.copy(centre)
  dust.points.quaternion.copy(lean)
  // The shaft also lights real surfaces: a hard pool on the boards and a warm bounce around it.
  const key = new T.SpotLight(0xffefcf, 62, 5, 0.092, 0.65, 2)
  key.position.copy(from)
  key.target.position.copy(to)
  const bounce = new T.PointLight(0xffe2b4, 1.5, 4.5, 1.7)
  bounce.position.set(drift[0] * 0.8, 0.42, drift[1] * 0.35)
  g.add(key, key.target, bounce)
  const glare = quiet(
    new T.Mesh(
      new T.CircleGeometry(0.17, 28),
      new T.MeshBasicMaterial({
        map: lib.maps.glow,
        color: 0xfff0cd,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    ),
    5,
  )
  glare.rotation.x = Math.PI / 2
  glare.position.y = 2.69
  // Two abutting planes share one coverage map. The first is the evidence target, centred under the leak.
  const { mat, u } = pool(lib)
  const patch = (x0: number, x1: number) => {
    const p = new T.PlaneGeometry(x1 - x0, 1),
      uv = p.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, (x0 + uv.getX(i) * (x1 - x0) + 0.49) / 1.78)
    const m = quiet(new T.Mesh(p, mat), 2)
    m.rotation.x = -Math.PI / 2
    m.position.set((x0 + x1) / 2, 0.009, 0)
    m.receiveShadow = true
    return m
  }
  const water = patch(-0.49, 0.49)
  const edge = patch(0.49, 1.29)
  const halo = quiet(new T.Mesh(new T.PlaneGeometry(1.78, 1), lib.halo), 1)
  halo.rotation.x = -Math.PI / 2
  halo.position.set(0.4, 0.004, 0)
  halo.receiveShadow = true
  const bead = new T.SphereGeometry(0.009, 12, 10),
    hoop = new T.RingGeometry(0.95, 1, 48),
    wet = new T.MeshStandardMaterial({
      color: 0xd8f1fb,
      emissive: 0x9cc4d2,
      emissiveIntensity: 0.55,
      roughness: 0.05,
      transparent: true,
      opacity: 0.85,
    })
  const drops = Array.from({ length: 4 }, () => {
    const m = quiet(new T.Mesh(bead, wet), 6)
    const ring = quiet(
      new T.Mesh(
        hoop,
        new T.MeshBasicMaterial({
          color: 0xd9f2fa,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      ),
      4,
    )
    ring.rotation.x = -Math.PI / 2
    return { m, ring }
  })
  return {
    root: g,
    water,
    edge,
    configure(roof: boolean, wet: boolean) {
      for (const o of [...beams, dust.points, key, bounce, glare]) o.visible = roof
      for (const o of [water, edge, halo]) o.visible = wet
    },
    update(a: DockMotion, ratio: number, loaded: (index: number) => boolean) {
      u.uTime.value = a.time
      u.uRipple.value = a.ripple
      u.uLoad.value.set(loaded(8) ? 1 : 0, loaded(10) ? 1 : 0)
      beams.forEach((b) => (b.material.uniforms.uTime.value = a.time))
      dust.mat.uniforms.uTime.value = a.time
      dust.points.geometry.setDrawRange(0, Math.round(dust.n * ratio))
      // Drops stretch as they accelerate, then collapse into the expanding ring.
      const stretch = 1 + Math.min(2.6, a.dripSpeed * 0.42)
      drops.forEach(({ m, ring }, i) => {
        m.visible = ring.visible = water.visible && (i === 0 || i < ratio * 4)
        const x = (i % 2 ? 1 : -1) * 0.06 * i,
          z = i ? 0.05 * Math.sin(i * 2.4) : 0
        m.position.set(x * 0.4, a.dripY, z * 0.4)
        m.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch))
        ring.position.set(x, 0.013, z)
        ring.scale.setScalar(0.02 + (0.3 - i * 0.05) * a.ripple)
        ring.material.opacity = 0.5 * Math.pow(1 - a.ripple, 1.5)
      })
    },
  }
}
