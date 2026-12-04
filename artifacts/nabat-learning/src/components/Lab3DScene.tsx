import { Canvas } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei';

function GoldSpecimen() {
  return (
    <group>
      <mesh castShadow receiveShadow position={[0, 0.24, 0]}>
        <cylinderGeometry args={[0.78, 0.78, 0.62, 48]} />
        <meshStandardMaterial color="#D6A84F" metalness={0.8} roughness={0.2} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 0.64, 0]}>
        <cylinderGeometry args={[0.42, 0.49, 0.18, 48]} />
        <meshStandardMaterial color="#D6A84F" metalness={0.8} roughness={0.2} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 0.82, 0]}>
        <torusGeometry args={[0.37, 0.12, 18, 56]} />
        <meshStandardMaterial color="#D6A84F" metalness={0.8} roughness={0.2} />
      </mesh>
    </group>
  );
}

export default function Lab3DScene() {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [3.3, 2.6, 4.4], fov: 42 }} shadows>
      <color attach="background" args={['#e8e6d7']} />
      <ambientLight intensity={1.35} />
      <directionalLight position={[4, 6, 5]} intensity={2.35} castShadow />
      <directionalLight position={[-4, 2, -3]} intensity={0.8} color="#789477" />
      <Environment preset="city" />
      <GoldSpecimen />
      <ContactShadows position={[0, -0.13, 0]} opacity={0.32} scale={4} blur={2.2} far={2.6} resolution={256} />
      <OrbitControls autoRotate autoRotateSpeed={0.7} enableZoom enablePan={false} minDistance={2.7} maxDistance={8} />
    </Canvas>
  );
}
