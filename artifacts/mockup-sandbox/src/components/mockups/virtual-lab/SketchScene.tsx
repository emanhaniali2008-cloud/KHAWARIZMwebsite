import { Canvas } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei';

type ModelShape = 'box' | 'sphere' | 'cylinder' | 'torus';

function GreenSpecimen({ shape }: { shape: ModelShape }) {
  return (
    <mesh castShadow receiveShadow>
      {shape === 'sphere' ? (
        <sphereGeometry args={[0.85, 48, 48]} />
      ) : shape === 'cylinder' ? (
        <cylinderGeometry args={[0.68, 0.82, 1.35, 48]} />
      ) : shape === 'torus' ? (
        <torusGeometry args={[0.7, 0.23, 24, 64]} />
      ) : (
        <boxGeometry args={[1.3, 1.3, 1.3]} />
      )}
      <meshStandardMaterial color="#173F35" metalness={0.72} roughness={0.25} />
    </mesh>
  );
}

export default function Lab3DScene({ shape = 'box' }: { shape?: ModelShape }) {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [3.3, 2.6, 4.4], fov: 42 }} shadows>
      <color attach="background" args={['#e8e6d7']} />
      <ambientLight intensity={1.35} />
      <directionalLight position={[4, 6, 5]} intensity={2.35} castShadow />
      <directionalLight position={[-4, 2, -3]} intensity={0.8} color="#789477" />
      <Environment preset="city" />
      <GreenSpecimen shape={shape} />
      <ContactShadows position={[0, -0.13, 0]} opacity={0.32} scale={4} blur={2.2} far={2.6} resolution={256} />
      <OrbitControls autoRotate autoRotateSpeed={0.7} enableZoom enablePan={false} minDistance={2.7} maxDistance={8} />
    </Canvas>
  );
}
