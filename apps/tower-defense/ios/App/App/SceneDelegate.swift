import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        let host = UIViewController()
        host.view.backgroundColor = UIColor(red: 8/255, green: 19/255, blue: 16/255, alpha: 1)
        let game = CAPBridgeViewController()
        host.addChild(game)
        host.view.addSubview(game.view)
        let safe = host.view.safeAreaLayoutGuide
        game.view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            game.view.topAnchor.constraint(equalTo: safe.topAnchor),
            game.view.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            game.view.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            game.view.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
        ])
        game.didMove(toParent: host)
        window?.rootViewController = host
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
