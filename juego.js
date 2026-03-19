class Juego extends Phaser.Scene {
    constructor() {
        super("Juego");
    }

    create() {
        // ---------------- PANTALLA ----------------
        this.ancho = this.scale.width;
        this.alto = this.scale.height;

        // ---------------- VELOCIDAD CONTROLADA ----------------
        this.baseSpeed = -90;
        this.speedVariance = 6;

        // ---------------- FONDO (loop con 2 sprites) ----------------
        const tex = this.textures.get("fondo");
        const src = tex.getSourceImage();
        const imgNaturalW = src.width;
        const imgNaturalH = src.height;
        const scale = this.alto / imgNaturalH;
        let displayW = Math.round(imgNaturalW * scale);
        const displayH = Math.round(imgNaturalH * scale);
        if (displayW < this.ancho) {
            const extraScaleX = this.ancho / displayW;
            displayW = Math.round(displayW * extraScaleX);
        }
        this.bg1 = this.add.image(0, 0, "fondo").setOrigin(0, 0);
        this.bg2 = this.add.image(displayW, 0, "fondo").setOrigin(0, 0);
        this.bg1.setDisplaySize(displayW, displayH);
        this.bg2.setDisplaySize(displayW, displayH);
        this.bgDisplayWidth = this.bg1.displayWidth;
        this.bg1.x = 0; this.bg2.x = this.bgDisplayWidth;
        this.bg1.setDepth(-2); this.bg2.setDepth(-2);
        this.bgSpeedFactor = Math.abs(this.baseSpeed) * 0.002;

        // Aguila
        this.bird = this.physics.add.sprite(Math.round(this.ancho * 0.28), this.alto / 2, "MID").setScale(1);
        this.bird.body.gravity.y = 900;
        this.bird.body.setSize(Math.round(this.bird.width * 0.6), Math.round(this.bird.height * 0.6));

        // GRUPOS
        this.pipes = this.physics.add.group();

        // grupo de flechas (pool) usando la textura "Arrow"
        this.bullets = this.physics.add.group({
            classType: Phaser.Physics.Arcade.Image,
            maxSize: 400,
            runChildUpdate: false
        });

        //  PUNTOS 
        this.puntos = 0;
        this.textoPuntos = this.add.text(20, 20, "Puntos: 0", {
            fontSize: "32px",
            fill: "#ffffff",
            fontStyle: "bold",
            stroke: "#000000",
            strokeThickness: 4
        });

        // CONTROL
        this.input.on("pointerdown", this.saltar, this);
        this.input.keyboard.on("keydown-SPACE", this.saltar, this);

        // GENERADOR DE TUBOS
        this.lastPipeCenterY = null;
        this.minCenterDelta = Math.round(this.alto * 0.28);
        this.baseGap = Math.round(Math.max(180, this.alto * 0.34));
        this.spawnDelay = 2000;
        this.minSpawnInterval = 1200;
        this.lastSpawnTime = 0;
        this.minHorizontalSeparation = Math.round(this.ancho * 0.45);

        this.time.addEvent({
            delay: this.spawnDelay,
            callback: this.crearTubos,
            callbackScope: this,
            loop: true
        });

        // ---------------- COLISION ----------------
        this.physics.add.collider(this.bird, this.pipes, this.gameOver, null, this);

        // overlap entre ave y flechas
        this.physics.add.overlap(this.bird, this.bullets, this.onHitByBullet, null, this);

        // ---------------- CONFIG FLECHAS (más grandes y más rápidas) ----------------
        this.bulletConfig = {
            minDelay: 500,
            maxDelay: 1200,
            minSpeed: -260,
            maxSpeed: -360,
            widthPx: 64,
            heightPx: 32
        };

        // iniciar loop aleatorio de spawn de flechas
        this.scheduleNextBullet();

        // inclinación
        this._maxTilt = 30;
        this._tiltLerp = 0.12;
        this._jumpTilt = -20;
    }

    update(time, delta) {
        this.verificarCaida();
        this.verificarPuntos();

        // mover fondo
        const moveX = this.bgSpeedFactor * delta;
        this.bg1.x -= moveX;
        this.bg2.x -= moveX;
        if (this.bg1.x + this.bgDisplayWidth <= 0) this.bg1.x = this.bg2.x + this.bgDisplayWidth;
        if (this.bg2.x + this.bgDisplayWidth <= 0) this.bg2.x = this.bg1.x + this.bgDisplayWidth;

        // texturas del ave según su velocidad
        const vy = this.bird.body.velocity.y;
        if (vy < -150) {
            if (this.bird.texture.key !== "UP") this.bird.setTexture("UP");
        } else if (vy > 150) {
            if (this.bird.texture.key !== "DOWN") this.bird.setTexture("DOWN");
        } else {
            if (this.bird.texture.key !== "MID") this.bird.setTexture("MID");
        }

        // inclinación suave
        const maxVyForTilt = 600;
        let targetAngle = Phaser.Math.Clamp((vy / maxVyForTilt) * this._maxTilt, -this._maxTilt, this._maxTilt);
        this.bird.angle = Phaser.Math.Linear(this.bird.angle, targetAngle, this._tiltLerp);

        // limpiar pipes fuera de pantalla
        this.pipes.getChildren().forEach(pipe => {
            if (pipe.x + pipe.displayWidth < -150) pipe.destroy();
        });

        // limpiar flechas fuera de pantalla (reutilizar pool)
        this.bullets.getChildren().forEach(b => {
            if (!b.active) return;
            if (b.x + (b.displayWidth || this.bulletConfig.widthPx) < -50) {
                this.bullets.killAndHide(b);
                if (b.body) b.body.enable = false;
            }
        });
    }

    saltar() {
        this.bird.setVelocityY(-350);
        this.bird.angle = this._jumpTilt;
    }

    verificarCaida() {
        if (this.bird.y > this.alto || this.bird.y < 0) {
            this.gameOver();
        }
    }

    verificarPuntos() {
        this.pipes.getChildren().forEach(pipe => {
            if (pipe.getData("tipo") === "arriba") {
                if (pipe.x + pipe.displayWidth / 2 < this.bird.x && !pipe.getData("pasado")) {
                    pipe.setData("pasado", true);
                    this.puntos++;
                    this.textoPuntos.setText("Puntos: " + this.puntos);
                }
            }
        });
    }

    crearTubos() {
        const now = this.time.now;
        if (now - this.lastSpawnTime < this.minSpawnInterval) {
            return;
        }

        const PIPE_W = 80;
        const PIPE_H = 400;
        const espacio = this.baseGap;

        const minV = this.baseSpeed - this.speedVariance;
        const maxV = this.baseSpeed + this.speedVariance;
        const velocidad = Phaser.Math.Between(minV, maxV);

        const minCenterY = PIPE_H / 2 + espacio / 2;
        const maxCenterY = this.alto - PIPE_H / 2 - espacio / 2;

        let centerY = Phaser.Math.Between(Math.round(minCenterY), Math.round(maxCenterY));
        if (this.lastPipeCenterY !== null) {
            let attempts = 0;
            while (Math.abs(centerY - this.lastPipeCenterY) < this.minCenterDelta && attempts < 12) {
                centerY = Phaser.Math.Between(Math.round(minCenterY), Math.round(maxCenterY));
                attempts++;
            }
            if (Math.abs(centerY - this.lastPipeCenterY) < this.minCenterDelta) {
                if (centerY > this.lastPipeCenterY) {
                    centerY = Math.min(maxCenterY, this.lastPipeCenterY + this.minCenterDelta);
                } else {
                    centerY = Math.max(minCenterY, this.lastPipeCenterY - this.minCenterDelta);
                }
            }
        }
        this.lastPipeCenterY = centerY;

        const topBottomY = centerY - espacio / 2;
        const bottomTopY = centerY + espacio / 2;
        const startX = this.ancho + PIPE_W * 1.5;

        let rightmostX = -Infinity;
        this.pipes.getChildren().forEach(p => {
            if (p.x > rightmostX) rightmostX = p.x;
        });
        if (rightmostX !== -Infinity) {
            const horizontalDistance = startX - rightmostX;
            if (horizontalDistance < this.minHorizontalSeparation) {
                return;
            }
        }

        let arriba = this.pipes.create(startX, topBottomY - PIPE_H, "pipe");
        arriba.setDisplaySize(PIPE_W, PIPE_H);
        arriba.setOrigin(0, 0);
        arriba.setFlipY(true);
        arriba.body.allowGravity = false;
        arriba.body.immovable = true;
        arriba.setVelocityX(velocidad);
        arriba.setData("tipo", "arriba");
        arriba.setData("pasado", false);
        arriba.body.setSize(Math.round(arriba.displayWidth), Math.round(arriba.displayHeight));
        arriba.body.setOffset(0, 0);

        let abajo = this.pipes.create(startX, bottomTopY, "pipe");
        abajo.setDisplaySize(PIPE_W, PIPE_H);
        abajo.setOrigin(0, 0);
        abajo.body.allowGravity = false;
        abajo.body.immovable = true;
        abajo.setVelocityX(velocidad);
        abajo.setData("tipo", "abajo");
        abajo.body.setSize(Math.round(abajo.displayWidth), Math.round(abajo.displayHeight));
        abajo.body.setOffset(0, 0);

        const maxAmplitude = Phaser.Math.Between(30, 80);
        const duration = Phaser.Math.Between(900, 1500);
        const deltaY = Phaser.Math.Between(-maxAmplitude, maxAmplitude);
        this.tweens.add({
            targets: [arriba, abajo],
            y: "+=" + deltaY,
            duration: duration,
            yoyo: true,
            repeat: -1,
            ease: "Sine.easeInOut"
        });

        this.lastSpawnTime = now;
    }

    scheduleNextBullet() {
        const d = Phaser.Math.Between(this.bulletConfig.minDelay, this.bulletConfig.maxDelay);
        this.time.addEvent({
            delay: d,
            callback: () => {
                this.spawnBullet();
                this.scheduleNextBullet();
            },
            callbackScope: this
        });
    }

    spawnBullet() {
        const bw = this.bulletConfig.widthPx;
        const bh = this.bulletConfig.heightPx;

        const marginY = Math.round(this.alto * 0.08);
        const y = Phaser.Math.Between(marginY, this.alto - marginY);
        const startX = this.ancho + bw;

        let b = this.bullets.get(startX, y, "Arrow");
        if (!b) return;

        b.setActive(true);
        b.setVisible(true);
        b.setPosition(startX, y);
        b.setDisplaySize(bw, bh);

        if (!b.body) {
            this.physics.world.enable(b);
        }
        b.body.allowGravity = false;

        const hitboxWidth = b.displayWidth * 0.5;
        const hitboxHeight = b.displayHeight * 0.6;
        b.body.setSize(hitboxWidth, hitboxHeight);

        const offsetX = (b.displayWidth - hitboxWidth) / -10;
        const offsetY = (b.displayHeight - hitboxHeight) / -10;
        b.body.setOffset(offsetX, offsetY);

        const vx = Phaser.Math.Between(this.bulletConfig.minSpeed, this.bulletConfig.maxSpeed);
        b.body.setVelocityX(vx);
        b.body.setImmovable(true);
    }

    onHitByBullet(bird, bullet) {
        if (!bullet || !bullet.active) return;

        this.bullets.killAndHide(bullet);
        if (bullet.body) bullet.body.enable = false;

        this.gameOver();
    }

    gameOver() {
        this.scene.start("GameOver", { puntos: this.puntos });
    }
}