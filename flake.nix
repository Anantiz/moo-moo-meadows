{
  description = "moo-moo-meadows: a playable copy of the CoW Protocol ecosystem";

  inputs.nixpkgs.url = "https://channels.nixos.org/nixos-26.11/nixexprs.tar.xz";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      each = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in {
      devShells = each (pkgs: {
        default = pkgs.mkShellNoCC {
          packages = [
            pkgs.nodejs_22
            pkgs.git
            # CoW's circuit-breaker-validator needs nothing but hexbytes.
            (pkgs.python3.withPackages (p: [ p.hexbytes ]))
          ];
        };
      });
    };
}
