import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';

function GoldSpecimen() {
  return (
    <mesh castShadow position={[0, 0, 0]}>
      <boxGeometry args={[1.45, 1.45, 1.45]} />
      <meshStandardMaterial color="#d6a84f" metalness={0.58} roughness={0.24} />
    </mesh>
  );
}

export default function Lab3DScene() {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [3.3, 2.6, 4.4], fov: 42 }} shadows>
      <color attach="background" args={['#e8e6d7']} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[4, 6, 5]} intensity={2.1} castShadow />
      <directionalLight position={[-4, 2, -3]} intensity={0.65} color="#789477" />
      <GoldSpecimen />
      <OrbitControls enablePan={false} minDistance={2.7} maxDistance={8} />
    </Canvas>
  );
}
