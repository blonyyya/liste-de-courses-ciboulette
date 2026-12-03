// Généré par Atelier — ne pas modifier (l'empreinte de ce fichier est vérifiée à la livraison).
export const FINGERPRINT = "atelier-4ffd6c99b30744ec";

export const SHARED = {
	"compte_demande": {
		"versions": {
			"1": {
				"revisions": {
					"0": {
						"fields": {
							"ref": {
								"type": "string",
								"required": true,
								"pattern": "^[0-9a-f-]{36}$"
							},
							"inscription": {
								"type": "object",
								"required": false,
								"fields": {
									"pseudo": {
										"type": "string",
										"required": true,
										"pattern": "^[A-Za-z0-9_-]{3,30}$"
									},
									"mot_de_passe": {
										"type": "string",
										"required": true,
										"pattern": "^.{8,72}$"
									}
								}
							},
							"connexion": {
								"type": "object",
								"required": false,
								"fields": {
									"pseudo": {
										"type": "string",
										"required": true,
										"pattern": "^.{1,30}$"
									},
									"mot_de_passe": {
										"type": "string",
										"required": true,
										"pattern": "^.{1,72}$"
									}
								}
							},
							"deconnexion": {
								"type": "boolean",
								"required": false
							}
						},
						"oneOf": [
							"inscription",
							"connexion",
							"deconnexion"
						]
					}
				}
			}
		},
		"examples": {
			"1": {
				"0": [
					{
						"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
						"inscription": {
							"pseudo": "alice",
							"mot_de_passe": "ciboulette42"
						}
					},
					{
						"ref": "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d",
						"connexion": {
							"pseudo": "alice",
							"mot_de_passe": "ciboulette42"
						}
					},
					{
						"ref": "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
						"deconnexion": true
					}
				]
			}
		},
		"counterexamples": {
			"1": {
				"0": [
					{
						"reason": "pseudo trop court",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"inscription": {
								"pseudo": "al",
								"mot_de_passe": "ciboulette42"
							}
						}
					},
					{
						"reason": "mot de passe trop court à l'inscription",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"inscription": {
								"pseudo": "alice",
								"mot_de_passe": "court"
							}
						}
					},
					{
						"reason": "ref manquant",
						"payload": {
							"connexion": {
								"pseudo": "alice",
								"mot_de_passe": "ciboulette42"
							}
						}
					},
					{
						"reason": "deux variantes à la fois",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"connexion": {
								"pseudo": "alice",
								"mot_de_passe": "ciboulette42"
							},
							"deconnexion": true
						}
					}
				]
			}
		}
	},
	"compte_reponse": {
		"versions": {
			"1": {
				"revisions": {
					"0": {
						"fields": {
							"ref": {
								"type": "string",
								"required": true,
								"pattern": "^[0-9a-f-]{36}$"
							},
							"accord": {
								"type": "object",
								"required": false,
								"fields": {
									"pseudo": {
										"type": "string",
										"required": false,
										"pattern": "^[A-Za-z0-9_-]{3,30}$"
									}
								}
							},
							"refus": {
								"type": "object",
								"required": false,
								"fields": {
									"motif": {
										"type": "string",
										"required": true,
										"enum": [
											"pseudo_pris",
											"identifiants_incorrects",
											"saisie_invalide"
										]
									}
								}
							}
						},
						"oneOf": [
							"accord",
							"refus"
						]
					}
				}
			}
		},
		"examples": {
			"1": {
				"0": [
					{
						"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
						"accord": {
							"pseudo": "alice"
						}
					},
					{
						"ref": "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d",
						"refus": {
							"motif": "identifiants_incorrects"
						}
					},
					{
						"ref": "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
						"accord": {}
					}
				]
			}
		},
		"counterexamples": {
			"1": {
				"0": [
					{
						"reason": "motif inconnu",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"refus": {
								"motif": "autre"
							}
						}
					},
					{
						"reason": "accord et refus à la fois",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"accord": {
								"pseudo": "alice"
							},
							"refus": {
								"motif": "pseudo_pris"
							}
						}
					}
				]
			}
		}
	},
	"courses_demande": {
		"versions": {
			"1": {
				"revisions": {
					"0": {
						"fields": {
							"ref": {
								"type": "string",
								"required": true,
								"pattern": "^[0-9a-f-]{36}$"
							},
							"charger": {
								"type": "boolean",
								"required": false
							},
							"ajouter": {
								"type": "object",
								"required": false,
								"fields": {
									"libelle": {
										"type": "string",
										"required": true,
										"pattern": "^.{1,100}$"
									}
								}
							},
							"cocher": {
								"type": "object",
								"required": false,
								"fields": {
									"article": {
										"type": "string",
										"required": true,
										"pattern": "^[0-9a-f-]{36}$"
									},
									"coche": {
										"type": "boolean",
										"required": true
									}
								}
							},
							"retirer": {
								"type": "object",
								"required": false,
								"fields": {
									"article": {
										"type": "string",
										"required": true,
										"pattern": "^[0-9a-f-]{36}$"
									}
								}
							},
							"consulter": {
								"type": "object",
								"required": false,
								"fields": {
									"liste": {
										"type": "string",
										"required": true,
										"pattern": "^[0-9a-f-]{36}$"
									}
								}
							},
							"dupliquer": {
								"type": "object",
								"required": false,
								"fields": {
									"liste": {
										"type": "string",
										"required": true,
										"pattern": "^[0-9a-f-]{36}$"
									}
								}
							}
						},
						"oneOf": [
							"charger",
							"ajouter",
							"cocher",
							"retirer",
							"consulter",
							"dupliquer"
						]
					}
				}
			}
		},
		"examples": {
			"1": {
				"0": [
					{
						"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
						"charger": true
					},
					{
						"ref": "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d",
						"ajouter": {
							"libelle": "ciboulette"
						}
					},
					{
						"ref": "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
						"cocher": {
							"article": "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e",
							"coche": true
						}
					},
					{
						"ref": "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b",
						"retirer": {
							"article": "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e"
						}
					},
					{
						"ref": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
						"consulter": {
							"liste": "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a"
						}
					},
					{
						"ref": "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
						"dupliquer": {
							"liste": "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a"
						}
					}
				]
			}
		},
		"counterexamples": {
			"1": {
				"0": [
					{
						"reason": "libellé vide",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"ajouter": {
								"libelle": ""
							}
						}
					},
					{
						"reason": "libellé de plus de 100 caractères",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"ajouter": {
								"libelle": "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
							}
						}
					},
					{
						"reason": "coche manquant",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"cocher": {
								"article": "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e"
							}
						}
					},
					{
						"reason": "deux variantes à la fois",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"charger": true,
							"ajouter": {
								"libelle": "pain"
							}
						}
					}
				]
			}
		}
	},
	"courses_etat": {
		"versions": {
			"1": {
				"revisions": {
					"0": {
						"fields": {
							"ref": {
								"type": "string",
								"required": true,
								"pattern": "^[0-9a-f-]{36}$"
							},
							"etat": {
								"type": "object",
								"required": false,
								"fields": {
									"en_cours": {
										"type": "object",
										"required": true,
										"fields": {
											"liste": {
												"type": "string",
												"required": false,
												"pattern": "^[0-9a-f-]{36}$"
											},
											"articles": {
												"type": "array",
												"required": true,
												"items": {
													"type": "object",
													"fields": {
														"article": {
															"type": "string",
															"required": true,
															"pattern": "^[0-9a-f-]{36}$"
														},
														"libelle": {
															"type": "string",
															"required": true,
															"pattern": "^.{1,100}$"
														},
														"coche": {
															"type": "boolean",
															"required": true
														}
													}
												}
											}
										}
									},
									"consultee": {
										"type": "object",
										"required": false,
										"fields": {
											"liste": {
												"type": "string",
												"required": true,
												"pattern": "^[0-9a-f-]{36}$"
											},
											"cree_le": {
												"type": "string",
												"required": true,
												"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$"
											},
											"articles": {
												"type": "array",
												"required": true,
												"items": {
													"type": "object",
													"fields": {
														"article": {
															"type": "string",
															"required": true,
															"pattern": "^[0-9a-f-]{36}$"
														},
														"libelle": {
															"type": "string",
															"required": true,
															"pattern": "^.{1,100}$"
														},
														"coche": {
															"type": "boolean",
															"required": true
														}
													}
												}
											}
										}
									},
									"listes_passees": {
										"type": "array",
										"required": true,
										"items": {
											"type": "object",
											"fields": {
												"liste": {
													"type": "string",
													"required": true,
													"pattern": "^[0-9a-f-]{36}$"
												},
												"cree_le": {
													"type": "string",
													"required": true,
													"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$"
												},
												"nb_articles": {
													"type": "number",
													"required": true
												}
											}
										}
									},
									"achats_passes": {
										"type": "array",
										"required": true,
										"items": {
											"type": "string",
											"pattern": "^.{1,100}$"
										}
									}
								}
							},
							"refus": {
								"type": "object",
								"required": false,
								"fields": {
									"motif": {
										"type": "string",
										"required": true,
										"enum": [
											"saisie_invalide",
											"introuvable"
										]
									}
								}
							}
						},
						"oneOf": [
							"etat",
							"refus"
						]
					}
				}
			}
		},
		"examples": {
			"1": {
				"0": [
					{
						"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
						"etat": {
							"en_cours": {
								"liste": "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d",
								"articles": [
									{
										"article": "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e",
										"libelle": "ciboulette",
										"coche": false
									}
								]
							},
							"listes_passees": [
								{
									"liste": "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a",
									"cree_le": "2026-11-16T09:30:00Z",
									"nb_articles": 12
								}
							],
							"achats_passes": [
								"pain",
								"lait",
								"ciboulette"
							]
						}
					},
					{
						"ref": "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d",
						"etat": {
							"en_cours": {
								"articles": []
							},
							"listes_passees": [],
							"achats_passes": []
						}
					},
					{
						"ref": "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
						"etat": {
							"en_cours": {
								"articles": []
							},
							"consultee": {
								"liste": "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a",
								"cree_le": "2026-11-16T09:30:00Z",
								"articles": [
									{
										"article": "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f",
										"libelle": "pain",
										"coche": true
									}
								]
							},
							"listes_passees": [
								{
									"liste": "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a",
									"cree_le": "2026-11-16T09:30:00Z",
									"nb_articles": 1
								}
							],
							"achats_passes": [
								"pain"
							]
						}
					},
					{
						"ref": "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b",
						"refus": {
							"motif": "introuvable"
						}
					}
				]
			}
		},
		"counterexamples": {
			"1": {
				"0": [
					{
						"reason": "achats_passes manquant",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"etat": {
								"en_cours": {
									"articles": []
								},
								"listes_passees": []
							}
						}
					},
					{
						"reason": "motif inconnu",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"refus": {
								"motif": "autre"
							}
						}
					},
					{
						"reason": "date non ISO",
						"payload": {
							"ref": "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c",
							"etat": {
								"en_cours": {
									"articles": []
								},
								"listes_passees": [
									{
										"liste": "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a",
										"cree_le": "16/11/2026",
										"nb_articles": 3
									}
								],
								"achats_passes": []
							}
						}
					}
				]
			}
		}
	}
};

export const CHANNEL = {
	fingerprint: FINGERPRINT,
	clientEmits: [
	{
		"name": "compte_demande",
		"version": 1
	},
	{
		"name": "courses_demande",
		"version": 1
	}
],
	clientReceives: [
	{
		"name": "compte_reponse",
		"version": 1
	},
	{
		"name": "courses_etat",
		"version": 1
	}
],
};
