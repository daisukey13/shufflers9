// シャッフラーズクラブのページ共通の、パックの透かし背景
export default function PuckBackground() {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: '100vw',
        height: '100vh',
        backgroundImage: "url('/shuffleboard-puck-blue.png')",
        backgroundSize: '60vmin',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'center',
        opacity: 0.08,
        pointerEvents: 'none',
        zIndex: 9999,
      }}
    />
  )
}
