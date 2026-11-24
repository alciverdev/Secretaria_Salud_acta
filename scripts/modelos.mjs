// Copia a public/modelos lo que usa la validación de identidad, para que la app lo sirva ella misma (sin depender de terceros):
// rostros (face-api), fondo blanco (MediaPipe) y lectura de texto (Tesseract). Corre antes de cada compilación (npm run build).
// Los dos archivos que no vienen en las librerías están en modelos-extra/.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const nm = (...p) => path.join(root, 'node_modules', ...p)
const out = path.join(root, 'public', 'modelos')
const copiar = (desde, hasta) => {
  fs.mkdirSync(path.dirname(hasta), { recursive: true })
  fs.copyFileSync(desde, hasta)
}

const ROSTROS = ['ssd_mobilenetv1_model', 'face_landmark_68_model', 'face_recognition_model']
for (const m of ROSTROS) for (const ext of ['-weights_manifest.json', '.bin']) copiar(nm('@vladmandic', 'face-api', 'model', m + ext), path.join(out, 'rostros', m + ext))

for (const f of fs.readdirSync(nm('@mediapipe', 'tasks-vision', 'wasm'))) copiar(nm('@mediapipe', 'tasks-vision', 'wasm', f), path.join(out, 'fondo', f))
copiar(path.join(root, 'modelos-extra', 'selfie_segmenter.tflite'), path.join(out, 'fondo', 'selfie_segmenter.tflite'))
copiar(path.join(root, 'modelos-extra', 'selfie_multiclass_256x256.tflite'), path.join(out, 'fondo', 'selfie_multiclass_256x256.tflite'))

copiar(nm('tesseract.js', 'dist', 'worker.min.js'), path.join(out, 'texto', 'worker.min.js'))
for (const f of fs.readdirSync(nm('tesseract.js-core')).filter((f) => /^tesseract-core(-simd)?-lstm\.(wasm\.js|wasm|js)$/.test(f))) copiar(nm('tesseract.js-core', f), path.join(out, 'texto', f))
copiar(path.join(root, 'modelos-extra', 'eng.traineddata.gz'), path.join(out, 'texto', 'eng.traineddata.gz'))
copiar(path.join(root, 'modelos-extra', 'spa.traineddata.gz'), path.join(out, 'texto', 'spa.traineddata.gz')) // NOVEDAD:cdp-rp-ocr: idioma español servido desde la propia app (sin CDN)

console.log('Modelos copiados en public/modelos')
