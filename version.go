package main

// version is stamped at build time via -ldflags "-X main.version=vX.Y.Z";
// builds without an exact release tag keep "dev" and skip the update check.
var version = "dev"
