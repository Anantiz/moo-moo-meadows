{
  description = "moo-moo-meadows: a playable CoW Protocol sandbox";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ];
      forAll = f: nixpkgs.lib.genAttrs systems (s: f nixpkgs.legacyPackages.${s});
    in {
      devShells = forAll (pkgs: {
        default = pkgs.mkShell {
          packages = with pkgs; [
            foundry            # anvil (the chain) and cast (inspect it)
            nodejs_22
            # python3 = the version nixpkgs has pre-built. python312 compiled dozens of packages from source.
            (python3.withPackages (p: [ p.hexbytes p.eth-typing p.pytest ]))
            just
            jq
            gh
          ];
          # The validator is a pinned submodule, imported from source. No pip, no venv.
          shellHook = ''
            export ANVIL_BIN=anvil   # the npm binary does not start on NixOS
            export PYTHONPATH="$PWD/vendor/circuit-breaker-validator''${PYTHONPATH:+:$PYTHONPATH}"
          '';
        };
      });
    };
}
