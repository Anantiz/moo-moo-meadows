{
  description = "moo-moo-meadows: CoW Protocol notes, case studies and scripts";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ];
      forAll = f: nixpkgs.lib.genAttrs systems (s: f nixpkgs.legacyPackages.${s});
    in
    {
      devShells = forAll (pkgs: {
        default = pkgs.mkShell {
          packages = with pkgs; [
            (python3.withPackages (p: with p; [
              requests          # call the CoW API
              pandas            # tables
              polars            # tables, for the local analytics
              matplotlib        # charts
              scikit-learn      # isolation forest, for the outlier scan
              duckdb            # SQL on local CSV and JSON files
              hexbytes          # needed by circuit-breaker-validator
              eth-typing        # needed by circuit-breaker-validator
              pytest
            ]))
            ruff                # Python lint and format
            sqlfluff            # SQL lint, for dune-queries
            foundry             # cast: decode transactions, call contracts
            jq
            curl
            gh
          ];

          # Print to the terminal instead of opening one pager per command.
          shellHook = ''
            export GH_PAGER=cat
          '';
        };
      });
    };
}
